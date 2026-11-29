"""Quem fica em área baixa: escolas e unidades de saúde dentro das manchas da triagem de terreno.

Roda no GitHub Actions (workflow dados.yml), depois de analise_terreno.py, porque o Overpass
(OpenStreetMap) não abre de todo lugar.

Método:
1. Baixa do OpenStreetMap as escolas (amenity=school, kindergarten) e as unidades de saúde
   (amenity=hospital, clinic, doctors e healthcare=hospital, clinic, centre) da caixa de Goiânia
   e região. Prédio desenhado como área vira um ponto no centro.
2. Junta repetidos: mesmo tipo e mesmo nome a menos de 150 m (o OSM às vezes tem o ponto e o prédio).
3. Vê em qual mancha de site/dados/analise.geojson cada ponto cai: fundo de vale (até 2 m acima do
   córrego) ou beira de vale (2 a 5 m).
4. Conta também quantos ficam dentro do limite de Goiânia (camada "limite" de osm.geojson).

O OpenStreetMap não tem todas as escolas e postos. O número é um piso, não o total.

Saída: site/dados/exposicao.geojson (só os pontos em área baixa) e site/dados/exposicao.json (contagens).
Uso:
    pip install shapely
    python3 scripts/exposicao.py            # baixa do Overpass
    python3 scripts/exposicao.py lugares.json   # usa uma resposta do Overpass já salva (para testar)
"""
import json, math, os, sys, time, urllib.parse, urllib.request
from datetime import date

from shapely.geometry import Point, shape
from shapely.strtree import STRtree

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DADOS = os.path.join(RAIZ, "site", "dados")
AGENTE = "onde-alaga/1.0 (dados abertos; https://github.com/gabriel-rodrigues-42/onde-alaga)"
OVERPASS = "https://overpass-api.de/api/interpreter"
CAIXA = tuple(float(v) for v in os.environ.get("CAIXA", "-49.55,-16.85,-49.05,-16.45").split(","))  # oeste, sul, leste, norte

ESCOLA = {"school", "kindergarten"}
SAUDE_AMENITY = {"hospital", "clinic", "doctors"}
SAUDE_HEALTHCARE = {"hospital", "clinic", "centre"}


def baixar():
    s, w, n, e = CAIXA[1], CAIXA[0], CAIXA[3], CAIXA[2]
    b = f"({s},{w},{n},{e})"
    q = (f'[out:json][timeout:170];('
         f'nwr["amenity"~"^(school|kindergarten)$"]{b};'
         f'nwr["amenity"~"^(hospital|clinic|doctors)$"]{b};'
         f'nwr["healthcare"~"^(hospital|clinic|centre)$"]{b};'
         f');out center tags;')
    for i in range(4):
        try:
            req = urllib.request.Request(OVERPASS, data=urllib.parse.urlencode({"data": q}).encode(), headers={"User-Agent": AGENTE})
            with urllib.request.urlopen(req, timeout=180) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as ex:  # rede instável: espera e tenta de novo
            print(f"  falhou ({ex}); tentativa {i + 1}")
            time.sleep(10 * (i + 1))
    raise SystemExit("Não consegui baixar do Overpass")


def tipo(tags):
    if tags.get("amenity") in ESCOLA:
        return "escola"
    if tags.get("amenity") in SAUDE_AMENITY or tags.get("healthcare") in SAUDE_HEALTHCARE:
        return "saude"
    return None


def metros(a, b):
    """Distância aproximada em metros entre dois pontos (lon, lat)."""
    kx = 111320 * math.cos(math.radians((a[1] + b[1]) / 2))
    return math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * 110574)


def lugares(resposta):
    vistos = []
    for el in resposta.get("elements", []):
        tags = el.get("tags", {})
        t = tipo(tags)
        if not t:
            continue
        if el["type"] == "node":
            pos = (el["lon"], el["lat"])
        elif "center" in el:
            pos = (el["center"]["lon"], el["center"]["lat"])
        else:
            continue
        nome = (tags.get("name") or "").strip()
        repetido = any(v["tipo"] == t and v["nome"] and v["nome"].lower() == nome.lower() and metros(v["pos"], pos) < 150 for v in vistos)
        if not repetido:
            vistos.append({"tipo": t, "nome": nome, "pos": pos})
    return vistos


def main():
    if len(sys.argv) > 1:
        resposta = json.load(open(sys.argv[1], encoding="utf-8"))
    else:
        print("Baixando escolas e unidades de saúde (Overpass)")
        resposta = baixar()

    analise = json.load(open(os.path.join(DADOS, "analise.geojson"), encoding="utf-8"))
    manchas = [shape(f["geometry"]) for f in analise["features"]]
    classes = [f["properties"]["classe"] for f in analise["features"]]
    arvore = STRtree(manchas)
    osm = json.load(open(os.path.join(DADOS, "osm.geojson"), encoding="utf-8"))
    limites = [shape(f["geometry"]) for f in osm["features"]
               if f["properties"]["camada"] == "limite" and len(f["geometry"]["coordinates"][0]) >= 4]

    todos = lugares(resposta)
    total = {"escola": 0, "saude": 0}
    conta = {c: {"escola": 0, "saude": 0} for c in ("fundo", "beira")}
    conta_gyn = {c: {"escola": 0, "saude": 0} for c in ("fundo", "beira")}
    total_gyn = {"escola": 0, "saude": 0}
    saida = []
    for lugar in todos:
        p = Point(lugar["pos"])
        em_gyn = any(l.contains(p) for l in limites)
        total[lugar["tipo"]] += 1
        if em_gyn:
            total_gyn[lugar["tipo"]] += 1
        achou = [classes[i] for i in arvore.query(p) if manchas[i].contains(p)]
        if not achou:
            continue
        classe = "fundo" if "fundo" in achou else "beira"
        conta[classe][lugar["tipo"]] += 1
        if em_gyn:
            conta_gyn[classe][lugar["tipo"]] += 1
        saida.append({"type": "Feature", "properties": {"tipo": lugar["tipo"], "nome": lugar["nome"], "classe": classe, "goiania": em_gyn},
                      "geometry": {"type": "Point", "coordinates": [round(lugar["pos"][0], 5), round(lugar["pos"][1], 5)]}})

    with open(os.path.join(DADOS, "exposicao.geojson"), "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "attribution": "© colaboradores do OpenStreetMap (ODbL)", "features": saida},
                  f, ensure_ascii=False, separators=(",", ":"))
    resumo = {"data": date.today().isoformat(), "fonte": "OpenStreetMap (ODbL) e triagem de terreno própria (Copernicus GLO-30)",
              "regiao": {"total": total, "fundo": conta["fundo"], "beira": conta["beira"]},
              "goiania": {"total": total_gyn, "fundo": conta_gyn["fundo"], "beira": conta_gyn["beira"]}}
    with open(os.path.join(DADOS, "exposicao.json"), "w", encoding="utf-8") as f:
        json.dump(resumo, f, ensure_ascii=False, indent=1)
    print(json.dumps(resumo, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
