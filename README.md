# Onde alaga?

Mapa aberto dos alagamentos de Goiânia e região. A pessoa busca o CEP ou o endereço (ou usa a localização) e vê quais pontos perto já alagaram, quantas pessoas moram em volta, a chuva prevista para as próximas 24 horas e o botão que abre o SMS da Defesa Civil (40199) já com o CEP. Cada ponto que alaga tem uma ficha com o que aconteceu, o que dá para fazer, quanto custa e qual cidade já fez.

Trilha do Hack Brasil 2026: **Meio ambiente & economia verde** (monitoramento climático e adaptação das cidades).

**Demo:** https://gabriel-rodrigues-42.github.io/onde-alaga/

## O problema

Goiânia tinha 20 pontos de alagamento em 2010 e 134 em 2025 (Defesa Civil, via [O Hoje, 2025](https://ohoje.com/2025/11/07/goiania-tem-134-pontos-de-alagamento/)). A lista só chegou ao público por jornal, sem coordenadas. O levantamento a laser (LiDAR) que a Prefeitura fez em 2024 não é público. Quem mora, compra casa ou dirige pela cidade não tem onde conferir onde a água vai parar.

## O que o projeto faz

| Parte | Como |
|---|---|
| Pontos que alagam | 21 pontos com fonte (os 10 piores e as áreas de risco da Defesa Civil, mais temporais noticiados), com fichas de opções e custos (`site/areas.js`) |
| Quem mora perto | Moradores dos setores do Censo 2022 (IBGE) a até 500 m de cada ponto, na proporção da área (`scripts/populacao.py`). Resultado de 29/11/2026: cerca de 81 mil pessoas, 5,6% de Goiânia |
| Quem atende perto | Unidades de saúde do cadastro oficial CNES (Ministério da Saúde) e escolas do OpenStreetMap a até 500 m de cada ponto (`scripts/exposicao.py`) |
| Triagem de terreno (só contexto) | Altura acima do córrego mais próximo (HAND simplificado) com o Copernicus GLO-30 (`scripts/analise_terreno.py`). Testada contra os pontos conhecidos, não passou do acaso (`validacao/LEIAME.md`), por isso vem desligada |
| Ficha da região | Busca por CEP (ViaCEP) ou endereço (Nominatim), localização do aparelho ou toque no mapa. Tudo calculado no navegador: pontos que já alagaram até 2 km, moradores em volta, escolas e saúde até 1 km, botão do SMS 40199 com o CEP, terreno e córrego mais perto (`site/regiao.js`) |
| Chuva prevista | Previsão hora a hora do Open-Meteo, comparada com o limite de 25 a 35 mm em que a Marginal Botafogo costuma fechar, e levada para o simulador (`site/chuva.js`) |
| Simulador da Marginal | Três cenários (hoje, plano oficial com parque-piloto, pista elevada) com a chuva em mm (`site/mapa.js`) |

Sem servidor e sem build: HTML, CSS e JavaScript puros, com [MapLibre GL JS](https://maplibre.org). Os dados são refeitos por um robô do GitHub Actions quando os scripts mudam (`.github/workflows/dados.yml`; a rodada semanal está desligada durante a avaliação do Hack Brasil), e a página é publicada no GitHub Pages (`.github/workflows/pages.yml`).

## Privacidade

O CEP vai do navegador direto para o ViaCEP, e o endereço para o Nominatim (OpenStreetMap), só para achar o ponto. Ele não vai para a URL, não passa por servidor nosso e não fica guardado (só um cache da sessão do próprio navegador, para não repetir a busca). O resultado fala da região, nunca de um imóvel. A busca só roda quando a pessoa aperta Buscar, como pede a [política do Nominatim](https://operations.osmfoundation.org/policies/nominatim/).

## Limites, ditos com clareza

- **A triagem de terreno não acerta.** Só 1 dos 21 pontos conhecidos cai dentro das manchas. Testamos também o FABDEM (sem prédios e árvores), depressões e caminho da água: nenhuma versão passou do acaso (`validacao/LEIAME.md`). Quase todo alagamento de Goiânia é enxurrada de rua, que um modelo de 30 metros não vê. Por isso a camada vem desligada e a ficha começa pelos pontos conhecidos.
- A conta de moradores supõe pessoas espalhadas por igual em cada setor do Censo, e as posições dos pontos são aproximadas: é uma ordem de grandeza.
- O OpenStreetMap não tem todas as escolas (o catálogo do INEP, que tem coordenadas, não abre para robôs): a lista de escolas é um piso.
- A chuva é previsão de modelo. O aviso oficial é o do INMET e o da Defesa Civil, e a página manda para eles primeiro.
- As posições dos pontos são aproximadas, a partir do nome da rua ou do bairro, porque a lista oficial não tem coordenadas.

## Rodar localmente

```bash
python3 -m http.server 8000 -d site
# abra http://localhost:8000
```

Refazer os dados (precisa de acesso ao Overpass, ao Nominatim e ao S3 público do Copernicus):

```bash
pip install rasterio scipy numpy shapely geopandas pyogrio
python3 scripts/baixar_osm.py
python3 scripts/analise_terreno.py
python3 scripts/populacao.py   # Censo 2022 (IBGE)
python3 scripts/exposicao.py   # CNES e escolas
node testes/fumaca.mjs          # teste da página (precisa do playwright)
```

## Levar para outra cidade

Os scripts leem estas variáveis de ambiente:

```bash
export CIDADE="Anápolis"                      # nome do município no OpenStreetMap
export CAIXA="-49.05,-16.42,-48.85,-16.22"    # oeste,sul,leste,norte
export MUNICIPIO_IBGE=5201108 MUNICIPIO_IBGE6=520110 UF=GO   # código do IBGE (7 e 6 dígitos)
python3 scripts/baixar_osm.py && python3 scripts/analise_terreno.py && python3 scripts/populacao.py && python3 scripts/exposicao.py
```

O `analise_terreno.py` baixa e junta sozinho os quadrados do Copernicus que cobrem a caixa. Falta deixar a página genérica: hoje o centro do mapa, a caixa da busca e os pontos de `site/areas.js` são de Goiânia.

## Origem do código

O mapa começou como uma página do site pessoal do autor ([gabriel-rodrigues-42/gabriel-rodrigues](https://github.com/gabriel-rodrigues-42/gabriel-rodrigues), repositório público criado em 16/11/2026). Ele foi copiado para cá sem o histórico, num commit que diz a origem, e adaptado como projeto independente. A busca da região e por CEP, o botão do SMS 40199, a chuva prevista, as contas com o Censo 2022 e o CNES, o teste de acerto da triagem, a correção dos polígonos do OpenStreetMap e a troca de cidade nos scripts foram feitas aqui.

## Licença

Código: MIT. Dados: OpenStreetMap (ODbL), Copernicus GLO-30 (ESA), IBGE (Censo 2022), CNES (Ministério da Saúde), ViaCEP e Open-Meteo (CC BY 4.0). Veja [LICENSE](LICENSE).

Feito por Gabriel Rodrigues, desenvolvedor, em Goiânia.
