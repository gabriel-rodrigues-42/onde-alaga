# Teste de acerto da triagem de terreno

Mede se a triagem de terreno acerta os pontos que já alagaram em Goiânia.

- `areas.json`: os 21 pontos conhecidos (posição aproximada, a partir do nome do bairro ou da rua).
- `p.py <modelo.tif>`: calcula com o pysheds a altura acima da drenagem (HAND, com rede de 0,25 e 1 km²), as depressões e o acúmulo de água.
- `ev.py`: conta quantos pontos caem a até 150 m de cada mancha e divide pela fração da área coberta (o "lift"). Lift 1 é o acaso.
- `fabdem.py`: baixa só o bloco S17W050 do FABDEM V1-2 (Universidade de Bristol, CC BY-NC-SA 4.0), o modelo sem prédios e árvores.

Resultado (29/11/2026): nenhuma versão passou do acaso de forma confiável.

| Modelo | Melhor HAND | Depressão ≥ 0,3 m | Acúmulo ≥ 0,05 km² |
|---|---|---|---|
| Copernicus GLO-30 (superfície) | 8/21, lift 0,83 | 13/21, lift 1,27 | 15/21, lift 0,97 |
| FABDEM (terreno sem prédios) | 6/21, lift 0,93 | 2/21, lift 1,16 | 15/21, lift 1,02 |

Os lifts acima de 2 (depressões grandes no FABDEM) vêm de 1 ou 2 pontos, pouco para concluir.

Rodar:

```bash
pip install "numpy<2.3" rasterio scipy pysheds remotezip
curl -o cop.tif https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_S17_00_W050_00_DEM/Copernicus_DSM_COG_10_S17_00_W050_00_DEM.tif
python3 validacao/p.py cop.tif && python3 validacao/ev.py
```
