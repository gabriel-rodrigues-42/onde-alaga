# Onde alaga?

Mapa aberto dos alagamentos de Goiânia e região. A pessoa busca um endereço (ou usa a localização) e vê se a região fica em fundo de vale, quais pontos perto já alagaram, a chuva prevista para as próximas 24 horas e como receber os alertas da Defesa Civil. Cada ponto que alaga tem uma ficha com o que aconteceu, o que dá para fazer, quanto custa e qual cidade já fez.

Trilha do Hack Brasil 2026: **Meio ambiente & economia verde** (monitoramento climático e adaptação das cidades).

**Demo:** https://gabriel-rodrigues-42.github.io/onde-alaga/

## O problema

Goiânia tinha 20 pontos de alagamento em 2010 e 134 em 2025 (Defesa Civil, via [O Hoje, 2025](https://ohoje.com/2025/11/07/goiania-tem-134-pontos-de-alagamento/)). A lista só chegou ao público por jornal, sem coordenadas. O levantamento a laser (LiDAR) que a Prefeitura fez em 2024 não é público. Quem mora, compra casa ou dirige pela cidade não tem onde conferir onde a água vai parar.

## O que o projeto faz

| Parte | Como |
|---|---|
| Pontos que alagam | 21 pontos com fonte (os 10 piores e as áreas de risco da Defesa Civil, mais temporais noticiados), com fichas de opções e custos (`site/areas.js`) |
| Triagem de terreno | Altura acima do córrego mais próximo (HAND simplificado) com o modelo de terreno Copernicus GLO-30 e os córregos do OpenStreetMap (`scripts/analise_terreno.py`) |
| Quem fica em área baixa | Escolas e unidades de saúde do OpenStreetMap cruzadas com a triagem (`scripts/exposicao.py`) |
| Ficha da região | Busca de endereço (Nominatim), localização do aparelho ou toque no mapa. Tudo calculado no navegador: classe do terreno, córrego mais perto, pontos que já alagaram até 2 km, lugares em área baixa até 1 km (`site/regiao.js`) |
| Chuva prevista | Previsão hora a hora do Open-Meteo, comparada com o limite de 25 a 35 mm em que a Marginal Botafogo costuma fechar, e levada para o simulador (`site/chuva.js`) |
| Simulador da Marginal | Três cenários (hoje, plano oficial com parque-piloto, pista elevada) com a chuva em mm (`site/mapa.js`) |

Sem servidor e sem build: HTML, CSS e JavaScript puros, com [MapLibre GL JS](https://maplibre.org). Os dados são refeitos por um robô do GitHub Actions toda segunda-feira (`.github/workflows/dados.yml`), e a página é publicada no GitHub Pages (`.github/workflows/pages.yml`).

## Privacidade

O endereço digitado vai do navegador direto para o Nominatim (OpenStreetMap), só para achar o ponto. Ele não vai para a URL, não passa por servidor nosso e não fica guardado (só um cache da sessão do próprio navegador, para não repetir a busca). O resultado fala da região, nunca de um imóvel. A busca só roda quando a pessoa aperta Buscar, como pede a [política do Nominatim](https://operations.osmfoundation.org/policies/nominatim/).

## Limites, ditos com clareza

- A triagem usa um modelo de **superfície** de 30 metros: prédios e árvores somam altura. Ela aponta onde olhar. Não diz que uma rua alaga e não substitui os mapas oficiais.
- Não vê galerias, bueiros, nem ruas que alagam longe de córrego (por isso a ficha avisa quando há um ponto que já alagou perto, mesmo fora das manchas).
- O OpenStreetMap não tem todas as escolas e unidades de saúde: a lista de lugares em área baixa é um piso.
- As posições dos pontos são aproximadas, a partir do nome da rua ou do bairro, porque a lista oficial não tem coordenadas.

## Rodar localmente

```bash
python3 -m http.server 8000 -d site
# abra http://localhost:8000
```

Refazer os dados (precisa de acesso ao Overpass, ao Nominatim e ao S3 público do Copernicus):

```bash
pip install rasterio scipy numpy shapely
python3 scripts/baixar_osm.py
python3 scripts/analise_terreno.py
python3 scripts/exposicao.py
```

## Levar para outra cidade

Os três scripts leem duas variáveis de ambiente:

```bash
export CIDADE="Anápolis"                      # nome do município no OpenStreetMap
export CAIXA="-49.05,-16.42,-48.85,-16.22"    # oeste,sul,leste,norte
python3 scripts/baixar_osm.py && python3 scripts/analise_terreno.py && python3 scripts/exposicao.py
```

O `analise_terreno.py` baixa e junta sozinho os quadrados do Copernicus que cobrem a caixa. Falta deixar a página genérica: hoje o centro do mapa, a caixa da busca e os pontos de `site/areas.js` são de Goiânia.

## Origem do código

O mapa começou como uma página do site pessoal do autor ([gabriel-rodrigues-42/gabriel-rodrigues](https://github.com/gabriel-rodrigues-42/gabriel-rodrigues), repositório público criado em 16/11/2026). Ele foi copiado para cá sem o histórico, num commit que diz a origem, e adaptado como projeto independente. A busca da região, a chuva prevista, a contagem de lugares em área baixa, a correção dos polígonos do OpenStreetMap e a troca de cidade nos scripts foram feitas aqui.

## Licença

Código: MIT. Dados: OpenStreetMap (ODbL), Copernicus GLO-30 (ESA) e Open-Meteo (CC BY 4.0). Veja [LICENSE](LICENSE).

Feito por Gabriel Rodrigues, desenvolvedor, em Goiânia.
