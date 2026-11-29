"""Quantas pessoas moram perto dos pontos que já alagaram, pelo Censo 2022 do IBGE.

Roda no GitHub Actions (workflow dados.yml). Baixa a malha de setores censitários de Goiás com a
população de cada setor (Censo Demográfico 2022, agregados por setor, variável v0001 = moradores) e,
para cada setor de Goiânia, soma a parte da população que mora a até RAIO metros de um ponto
conhecido (scripts/pontos_conhecidos.py), na proporção da área do setor dentro desse raio.

A conta supõe que as pessoas se espalham por igual dentro do setor. As posições dos pontos são
aproximadas. O número é uma ordem de grandeza, não uma contagem de quem é atingido.

Saída: site/dados/populacao.json.
Uso:
    pip install geopandas pyogrio
    python3 scripts/populacao.py
"""
import io, json, os, re, sys, tempfile, time, urllib.request, zipfile
from datetime import date

import geopandas as gpd
import pandas as pd
from shapely.geometry import Point
from shapely.ops import unary_union

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pontos_conhecidos import pontos  # noqa: E402

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DADOS = os.path.join(RAIZ, "site", "dados")
AGENTE = "onde-alaga/1.0 (dados abertos; https://github.com/gabriel-rodrigues-42/onde-alaga)"
MUNICIPIO = os.environ.get("MUNICIPIO_IBGE", "5208707")
UF, SIGLA = MUNICIPIO[:2], os.environ.get("UF", "GO")
RAIO = 500
ATRIB = "https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/malha_com_atributos/setores/"
MALHA = "https://geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/malhas_de_setores_censitarios__divisoes_intramunicipais/censo_2022/setores/gpkg/UF/"
BASICO = "https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/Agregados_por_Setor_csv/"
UTM = "EPSG:31982"  # SIRGAS 2000 / UTM 22S, em metros


def baixar(url):
    for i in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": AGENTE})
            with urllib.request.urlopen(req, timeout=600) as r:
                return r.read()
        except Exception as ex:
            print(f"  falhou ({ex}); tentativa {i + 1}")
            time.sleep(10 * (i + 1))
    raise SystemExit(f"Não consegui baixar {url}")


def listar(url):
    html = baixar(url).decode("latin-1")
    return [h for h in re.findall(r'href="([^"]+)"', html) if not h.startswith(("?", "/", "http"))]


def da_uf(nomes):
    return [n for n in nomes if re.search(rf"(^|[_/]){UF}[_.]|(^|[_/]){SIGLA}[_.]|_{SIGLA}_|^{SIGLA}", n)]


def abrir_gpkg(dados, nome):
    pasta = tempfile.mkdtemp()
    if nome.lower().endswith(".zip"):
        with zipfile.ZipFile(io.BytesIO(dados)) as z:
            z.extractall(pasta)
        arq = next(os.path.join(r, f) for r, _, fs in os.walk(pasta) for f in fs if f.lower().endswith((".gpkg", ".shp")))
    else:
        arq = os.path.join(pasta, nome)
        open(arq, "wb").write(dados)
    return gpd.read_file(arq)


def coluna(df, *nomes):
    m = {c.lower(): c for c in df.columns}
    for n in nomes:
        if n.lower() in m:
            return m[n.lower()]
    return None


def achar(url, fundo=3):
    """Arquivos .zip/.gpkg da UF numa pasta do FTP do IBGE, descendo nas subpastas (BR/, UF/, GO/)."""
    nomes = listar(url)
    arquivos = [url + n for n in da_uf(nomes) if not n.endswith("/")]
    if arquivos or fundo == 0:
        return arquivos
    for n in nomes:
        if n.endswith("/") and (n.strip("/").upper() in ("UF", SIGLA, UF) or n in da_uf(nomes)):
            arquivos += achar(url + n, fundo - 1)
    for n in nomes:  # pasta da UF sem a sigla no nome do arquivo
        if n.endswith("/") and n.strip("/").upper() in (SIGLA, UF):
            arquivos += [url + n + m for m in listar(url + n) if m.lower().endswith((".zip", ".gpkg"))]
    return list(dict.fromkeys(arquivos))


def setores():
    """Malha de setores da UF com a população (v0001)."""
    for pasta in ("gpkg/", "shp/"):
        try:
            cand = achar(ATRIB + pasta)
        except SystemExit:
            continue
        print("malha com atributos", pasta, cand)
        if cand:
            print("baixando", cand[0])
            gdf = abrir_gpkg(baixar(cand[0]), cand[0].split("/")[-1])
            print("  colunas:", list(gdf.columns)[:40])
            if coluna(gdf, "v0001"):
                return gdf, f"IBGE, Censo 2022, malha com atributos ({cand[0].split('/')[-1]})"
    # Plano B: malha sem atributos + tabela básica do Brasil
    nomes = achar(MALHA)
    print("malha UF", nomes)
    gdf = abrir_gpkg(baixar(nomes[0]), nomes[0].split("/")[-1])
    nome_b = next(n for n in listar(BASICO) if "basico" in n.lower())
    with zipfile.ZipFile(io.BytesIO(baixar(BASICO + nome_b))) as z:
        csv = next(n for n in z.namelist() if n.lower().endswith(".csv"))
        tab = pd.read_csv(z.open(csv), sep=";", dtype=str, encoding="latin-1")
    cs = coluna(tab, "CD_SETOR")
    tab = tab[tab[cs].str.startswith(MUNICIPIO)][[cs, coluna(tab, "v0001")]]
    tab.columns = ["CD_SETOR", "v0001"]
    gdf = gdf.merge(tab, left_on=coluna(gdf, "CD_SETOR"), right_on="CD_SETOR", how="left")
    return gdf, f"IBGE, Censo 2022, malha de setores e {nome_b}"


def main():
    conhecidos = pontos()
    gdf, fonte = setores()
    cm = coluna(gdf, "CD_MUN")
    if cm:
        gdf = gdf[gdf[cm].astype(str) == MUNICIPIO]
    else:
        gdf = gdf[gdf[coluna(gdf, "CD_SETOR")].astype(str).str.startswith(MUNICIPIO)]
    pop = coluna(gdf, "v0001")
    gdf = gdf.assign(pop=pd.to_numeric(gdf[pop].astype(str).str.replace(",", "."), errors="coerce").fillna(0)).to_crs(UTM)
    gdf = gdf[gdf.geometry.notna() & ~gdf.geometry.is_empty]
    gdf["area"] = gdf.geometry.area
    total = int(gdf["pop"].sum())
    print(f"{len(gdf)} setores, {total} moradores em {MUNICIPIO}")

    pts = gpd.GeoSeries([Point(c["pos"]) for c in conhecidos], crs="EPSG:4326").to_crs(UTM)
    def perto_de(geom):
        dentro = gdf.geometry.intersection(geom).area
        return float((gdf["pop"] * (dentro / gdf["area"])).sum())

    por_ponto = {c["id"]: int(round(perto_de(p.buffer(RAIO)), -1)) for c, p in zip(conhecidos, pts)}
    juntos = int(round(perto_de(unary_union([p.buffer(RAIO) for p in pts])), -2))
    resumo = {"data": date.today().isoformat(), "fonte": fonte, "municipio": MUNICIPIO, "raio": RAIO,
              "moradores_municipio": total, "setores": int(len(gdf)), "perto_de_algum_ponto": juntos, "pontos": len(conhecidos), "por_ponto": por_ponto}
    with open(os.path.join(DADOS, "populacao.json"), "w", encoding="utf-8") as f:
        json.dump(resumo, f, ensure_ascii=False, indent=1)
    print(json.dumps(resumo, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
