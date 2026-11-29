"""Escolas e unidades de saúde perto dos pontos que já alagaram.

Roda no GitHub Actions (workflow dados.yml), porque a API do CNES e o Overpass não abrem de todo lugar.

Fontes:
- Unidades de saúde: CNES, o cadastro oficial do Ministério da Saúde (API de dados abertos,
  apidadosabertos.saude.gov.br), só os tipos que atendem gente na rua: posto e unidade básica,
  policlínica, hospital, unidade mista, pronto-socorro e UPA. Município de Goiânia (IBGE 520870).
- Escolas: OpenStreetMap (amenity=school, kindergarten). O catálogo de escolas do INEP, que tem
  coordenadas, não abre de robô; o OpenStreetMap não tem todas, então o número de escolas é um piso.

Método: para cada lugar, mede a distância até o ponto conhecido mais perto (scripts/pontos_conhecidos.py)
e guarda os que ficam a até RAIO metros. As posições dos pontos são aproximadas (nome do bairro ou da
rua), por isso o raio é largo. Guarda também se o lugar cai numa mancha da triagem de terreno, só como
contexto (a triagem não acertou os pontos conhecidos; ver validacao/LEIAME.md).

Saída: site/dados/exposicao.geojson (lugares perto) e site/dados/exposicao.json (contagens).
Uso:
    pip install shapely
    python3 scripts/exposicao.py
"""
import json, math, os, sys, time, urllib.parse, urllib.request
from datetime import date

from shapely.geometry import Point, shape
from shapely.strtree import STRtree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pontos_conhecidos import pontos  # noqa: E402

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DADOS = os.path.join(RAIZ, "site", "dados")
AGENTE = "onde-alaga/1.0 (dados abertos; https://github.com/gabriel-rodrigues-42/onde-alaga)"
OVERPASS = "https://overpass-api.de/api/interpreter"
CNES = "https://apidadosabertos.saude.gov.br/cnes/estabelecimentos"
MUNICIPIO = os.environ.get("MUNICIPIO_IBGE6", "520870")
CAIXA = tuple(float(v) for v in os.environ.get("CAIXA", "-49.55,-16.85,-49.05,-16.45").split(","))  # oeste, sul, leste, norte
RAIO = 500

# Tipos de unidade do CNES (tabela /cnes/tipounidades).
TIPOS_SAUDE = {1: "Posto de saúde", 2: "Unidade básica de saúde", 4: "Policlínica", 5: "Hospital geral",
               7: "Hospital especializado", 15: "Unidade mista", 20: "Pronto-socorro geral",
               21: "Pronto-socorro especializado", 73: "UPA ou pronto atendimento"}


def pedir(url, data=None, tentativas=4, espera=5):
    for i in range(tentativas):
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": AGENTE})
            with urllib.request.urlopen(req, timeout=180) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as ex:  # rede instável: espera e tenta de novo
            print(f"  falhou ({ex}); tentativa {i + 1}")
            time.sleep(espera * (i + 1))
    return None


def saude_cnes():
    lugares, vistos = [], 0
    for tipo in TIPOS_SAUDE:
        off = 0
        while True:
            q = urllib.parse.urlencode({"codigo_municipio": MUNICIPIO, "codigo_tipo_unidade": tipo, "limit": 20, "offset": off})
            r = pedir(f"{CNES}?{q}")
            if r is None:
                raise SystemExit("Não consegui baixar do CNES")
            es = r.get("estabelecimentos", [])
            for e in es:
                vistos += 1
                lat, lon = e.get("latitude_estabelecimento_decimo_grau"), e.get("longitude_estabelecimento_decimo_grau")
                if not lat or not lon:
                    continue
                nome = (e.get("nome_fantasia") or e.get("nome_razao_social") or "").strip()
                lugares.append({"tipo": "saude", "nome": nome.title(), "cnes": e.get("codigo_cnes"),
                                "detalhe": TIPOS_SAUDE[tipo], "pos": (float(lon), float(lat))})
            if len(es) < 20:
                break
            off += 20
    print(f"CNES: {vistos} unidades dos tipos escolhidos, {len(lugares)} com posição")
    return lugares, vistos


def escolas_osm():
    s, w, n, e = CAIXA[1], CAIXA[0], CAIXA[3], CAIXA[2]
    q = f'[out:json][timeout:170];nwr["amenity"~"^(school|kindergarten)$"]({s},{w},{n},{e});out center tags;'
    r = pedir(OVERPASS, data=urllib.parse.urlencode({"data": q}).encode(), espera=10)
    if r is None:
        raise SystemExit("Não consegui baixar do Overpass")
    vistos = []
    for el in r.get("elements", []):
        tags = el.get("tags", {})
        if el["type"] == "node":
            pos = (el["lon"], el["lat"])
        elif "center" in el:
            pos = (el["center"]["lon"], el["center"]["lat"])
        else:
            continue
        nome = (tags.get("name") or "").strip()
        if any(v["nome"] and v["nome"].lower() == nome.lower() and metros(v["pos"], pos) < 150 for v in vistos):
            continue  # o OpenStreetMap às vezes tem o ponto e o prédio
        vistos.append({"tipo": "escola", "nome": nome, "detalhe": "Escola ou creche", "pos": pos})
    return vistos


def metros(a, b):
    """Distância aproximada em metros entre dois pontos (lon, lat)."""
    kx = 111320 * math.cos(math.radians((a[1] + b[1]) / 2))
    return math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * 110574)


def main():
    conhecidos = pontos()
    analise = json.load(open(os.path.join(DADOS, "analise.geojson"), encoding="utf-8"))
    manchas = [shape(f["geometry"]) for f in analise["features"]]
    classes = [f["properties"]["classe"] for f in analise["features"]]
    arvore = STRtree(manchas)
    osm = json.load(open(os.path.join(DADOS, "osm.geojson"), encoding="utf-8"))
    limites = [shape(f["geometry"]) for f in osm["features"]
               if f["properties"]["camada"] == "limite" and len(f["geometry"]["coordinates"][0]) >= 4]

    print("Baixando unidades de saúde (CNES)")
    saude, saude_total_cnes = saude_cnes()
    print("Baixando escolas (OpenStreetMap)")
    escolas = [e for e in escolas_osm() if any(l.contains(Point(e["pos"])) for l in limites)]

    total = {"escola": len(escolas), "saude": len(saude)}
    perto = {"escola": 0, "saude": 0}
    saida = []
    for lugar in escolas + saude:
        d, ponto = min((metros(lugar["pos"], c["pos"]), c["id"]) for c in conhecidos)
        if d > RAIO:
            continue
        perto[lugar["tipo"]] += 1
        p = Point(lugar["pos"])
        achou = [classes[i] for i in arvore.query(p) if manchas[i].contains(p)]
        props = {"tipo": lugar["tipo"], "nome": lugar["nome"], "detalhe": lugar["detalhe"], "ponto": ponto,
                 "distancia": int(round(d, -1)), "classe": ("fundo" if "fundo" in achou else "beira") if achou else "", "goiania": True}
        if lugar.get("cnes"):
            props["cnes"] = lugar["cnes"]
        saida.append({"type": "Feature", "properties": props,
                      "geometry": {"type": "Point", "coordinates": [round(lugar["pos"][0], 5), round(lugar["pos"][1], 5)]}})
    saida.sort(key=lambda f: f["properties"]["distancia"])

    with open(os.path.join(DADOS, "exposicao.geojson"), "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "attribution": "CNES (Ministério da Saúde) e © colaboradores do OpenStreetMap (ODbL)",
                   "features": saida}, f, ensure_ascii=False, separators=(",", ":"))
    resumo = {"data": date.today().isoformat(), "raio": RAIO, "pontos": len(conhecidos),
              "fonte": {"saude": "CNES, Ministério da Saúde (API de dados abertos)", "escola": "OpenStreetMap (ODbL)"},
              "tipos_saude": list(TIPOS_SAUDE.values()),
              "goiania": {"total": total, "perto": perto}}
    with open(os.path.join(DADOS, "exposicao.json"), "w", encoding="utf-8") as f:
        json.dump(resumo, f, ensure_ascii=False, indent=1)
    print(json.dumps(resumo, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
