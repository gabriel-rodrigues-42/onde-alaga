# Baixa só o quadrado S17W050 do FABDEM (terreno sem prédios) de dentro do zip remoto.
import sys, urllib.request
from remotezip import RemoteZip
URL = "https://data.bris.ac.uk/datasets/s5hqmjcdj8yo2ibzi9b4ew3sn/S20W050-S10W040_FABDEM_V1-2.zip"
with RemoteZip(URL) as z:
    nomes = [n for n in z.namelist() if "S17W050" in n]
    print(nomes)
    z.extract(nomes[0], ".")
    print("ok", nomes[0])
