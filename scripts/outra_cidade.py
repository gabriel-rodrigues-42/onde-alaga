"""Prova de que o método roda em outra cidade: o que os dados nacionais já dizem sobre um município
antes de alguém mapear os pontos de alagamento dele.

Usa as mesmas fontes de Goiânia, todas nacionais: moradores por setor do Censo 2022 (IBGE) e unidades
de saúde do CNES (Ministério da Saúde). Falta só o que é local: a lista de pontos que alagam, com
coordenadas, que cada Defesa Civil municipal tem.

Saída: site/dados/cidades/<slug>.json.
Uso:
    pip install geopandas pyogrio shapely
    python3 scripts/outra_cidade.py anapolis "Anápolis" 5201108 GO
"""
import json, os, sys
from datetime import date

slug, nome, ibge, uf = sys.argv[1:5]
os.environ["MUNICIPIO_IBGE"], os.environ["MUNICIPIO_IBGE6"], os.environ["UF"] = ibge, ibge[:6], uf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import populacao  # noqa: E402  (lê as variáveis acima ao importar)
import exposicao  # noqa: E402

gdf, fonte = populacao.setores()
cm = populacao.coluna(gdf, "CD_MUN")
gdf = gdf[gdf[cm].astype(str) == ibge]
pop = populacao.coluna(gdf, "v0001")
moradores = int(gdf[pop].astype(str).str.replace(",", ".").astype(float).fillna(0).sum())
saude, _ = exposicao.saude_cnes()
tipos = {}
for s in saude:
    tipos[s["detalhe"]] = tipos.get(s["detalhe"], 0) + 1
saida = {"data": date.today().isoformat(), "cidade": nome, "uf": uf, "ibge": ibge,
         "moradores": moradores, "setores": int(len(gdf)), "saude": len(saude), "saude_por_tipo": tipos,
         "fontes": {"moradores": fonte, "saude": "CNES, Ministério da Saúde (API de dados abertos)"},
         "falta": "lista de pontos que alagam, com coordenadas, da Defesa Civil municipal"}
pasta = os.path.join(populacao.DADOS, "cidades")
os.makedirs(pasta, exist_ok=True)
with open(os.path.join(pasta, f"{slug}.json"), "w", encoding="utf-8") as f:
    json.dump(saida, f, ensure_ascii=False, indent=1)
print(json.dumps(saida, ensure_ascii=False, indent=1))
