import urllib.request, json, re, collections
def get(u, n=0, lim=400000):
    try:
        req = urllib.request.Request(u, headers={"User-Agent": "onde-alaga/1.0 (dados abertos)"})
        with urllib.request.urlopen(req, timeout=90) as r:
            b = r.read(lim)
            print("OK", r.status, u, len(b))
            if n: print(b[:n].decode("utf-8", "replace"))
            return b
    except Exception as e:
        print("ERRO", u, e)
def lista(u):
    b = get(u)
    if not b: return []
    hs = [h for h in re.findall(r'href="([^"]+)"', b.decode("latin-1")) if not h.startswith(("?", "/", "http"))]
    print("  ", hs[:80]); return hs
base = "https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/"
for sub in lista(base + "malha_com_atributos/"):
    if sub.endswith("/"):
        for s2 in lista(base + "malha_com_atributos/" + sub):
            if s2.endswith("/") and ("GO" in s2 or "UF" in s2.upper()): lista(base + "malha_com_atributos/" + sub + s2)
lista(base + "Agregados_por_Setor_csv/")
g = "https://geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/malhas_de_setores_censitarios__divisoes_intramunicipais/censo_2022/setores/"
for s in lista(g):
    if s.endswith("/"): lista(g + s)
# CNES: tipos em Goiânia
tipos = collections.Counter(); com_pos = 0; total = 0
for off in range(0, 20000, 20):
    b = get(f"https://apidadosabertos.saude.gov.br/cnes/estabelecimentos?codigo_municipio=520870&limit=20&offset={off}")
    if not b: break
    es = json.loads(b).get("estabelecimentos", [])
    if not es: break
    for e in es:
        total += 1; tipos[e.get("codigo_tipo_unidade")] += 1
        if e.get("latitude_estabelecimento_decimo_grau"): com_pos += 1
    if off > 600: break
print("CNES amostra", total, "com posição", com_pos, tipos.most_common())
get("https://apidadosabertos.saude.gov.br/cnes/estabelecimentos?codigo_municipio=520870&codigo_tipo_unidade=5&limit=20&offset=0", 600)
get("https://apidadosabertos.saude.gov.br/cnes/tipounidades", 3000)
