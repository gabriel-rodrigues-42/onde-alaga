import urllib.request, json, re
def get(u, n=600):
    try:
        req = urllib.request.Request(u, headers={"User-Agent": "onde-alaga/1.0 (dados abertos)"})
        with urllib.request.urlopen(req, timeout=60) as r:
            b = r.read(200000)
            print("OK", r.status, u, len(b)); print(b[:n].decode("utf-8", "replace")); return b
    except Exception as e:
        print("ERRO", u, e)
get("https://apidadosabertos.saude.gov.br/cnes/estabelecimentos?codigo_municipio=520870&limit=20&offset=0", 1500)
get("https://apidadosabertos.saude.gov.br/cnes/estabelecimentos?codigo_municipio=520870&limit=20&offset=20", 300)
b = get("https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/", 100)
if b: print(re.findall(r'href="([^"]+)"', b.decode("latin-1"))[:60])
b = get("https://geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/malhas_de_setores_censitarios__divisoes_intramunicipais/censo_2022/", 100)
if b: print(re.findall(r'href="([^"]+)"', b.decode("latin-1"))[:60])
get("https://apiprevmet3.inmet.gov.br/avisos/ativos", 800)
get("https://viacep.com.br/ws/74230010/json/", 400)
b = get("https://www.gov.br/inep/pt-br/acesso-a-informacao/dados-abertos/inep-data/catalogo-de-escolas", 100)
if b: print([h for h in re.findall(r'href="([^"]+)"', b.decode("utf-8","replace")) if "csv" in h.lower() or "catalogo" in h.lower() or "download" in h.lower()][:30])
