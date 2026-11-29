// Onde alaga? A ficha da região: busca de endereço, "usar minha localização" e toque no mapa.
//
// Para um ponto, mostra (tudo calculado no navegador, sem servidor):
// - se a região cai no fundo ou na beira de vale da triagem de terreno (dados/analise.geojson);
// - o córrego com nome mais perto (dados/osm.geojson) e a distância até ele;
// - os pontos de alagamento conhecidos até 2 km (areas.js), que abrem a ficha de cada um;
// - escolas e unidades de saúde em área baixa até 1 km (dados/exposicao.geojson);
// - a chuva prevista para hoje, quando chuva.js já carregou a previsão;
// - como receber os alertas da Defesa Civil.
//
// A busca usa o Nominatim (OpenStreetMap) só quando a pessoa aperta Buscar (a política do Nominatim
// proíbe autocompletar), no máximo um pedido por segundo e com cache na sessão. O endereço não vai
// para a URL nem fica guardado. O resultado fala da região (raio de algumas centenas de metros),
// nunca de um imóvel.
(() => {
  const CAIXA = { oeste: -49.75, sul: -16.95, leste: -48.85, norte: -16.35 };
  const NOMINATIM = "https://nominatim.openstreetmap.org/search";
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const fmtM = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`);

  const form = document.getElementById("form-busca");
  const campo = document.getElementById("campo-busca");
  const saida = document.getElementById("resultados-busca");
  const botaoLocal = document.getElementById("usar-local");
  if (!form) return;

  // ---------- Geometria (graus -> metros perto de Goiânia) ----------
  const KY = 110574;
  const kx = (lat) => 111320 * Math.cos((lat * Math.PI) / 180);
  function distM(a, b) {
    const k = kx((a[1] + b[1]) / 2);
    return Math.hypot((a[0] - b[0]) * k, (a[1] - b[1]) * KY);
  }
  function distSegM(p, a, b) {
    const k = kx(p[1]);
    const ax = (a[0] - p[0]) * k, ay = (a[1] - p[1]) * KY, bx = (b[0] - p[0]) * k, by = (b[1] - p[1]) * KY;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
    return Math.hypot(ax + t * dx, ay + t * dy);
  }
  function dentroAnel(p, anel) {
    let dentro = false;
    for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
      const [xi, yi] = anel[i], [xj, yj] = anel[j];
      if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) dentro = !dentro;
    }
    return dentro;
  }
  const dentroPoligono = (p, aneis) => dentroAnel(p, aneis[0]) && !aneis.slice(1).some((b) => dentroAnel(p, b));
  const caixaDe = (aneis) => aneis[0].reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [180, 90, -180, -90]);

  // ---------- Índices, montados uma vez quando o mapa fica pronto ----------
  let OA = null, manchas = [], corregos = [], marcador = null;
  function preparar() {
    OA = window.ondeAlaga;
    manchas = (OA.analise?.features || []).flatMap((f) => {
      const polis = f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [f.geometry.coordinates];
      return polis.map((aneis) => ({ classe: f.properties.classe, aneis, caixa: caixaDe(aneis) }));
    });
    corregos = (OA.osm?.features || []).filter((f) => f.properties.camada === "corrego" && f.properties.nome)
      .map((f) => ({ nome: f.properties.nome, pts: f.geometry.coordinates, caixa: caixaDe([f.geometry.coordinates]) }));
  }

  function classeEm(p) {
    let achou = null;
    for (const m of manchas) {
      const [x0, y0, x1, y1] = m.caixa;
      if (p[0] < x0 || p[0] > x1 || p[1] < y0 || p[1] > y1) continue;
      if (dentroPoligono(p, m.aneis)) { if (m.classe === "fundo") return "fundo"; achou = "beira"; }
    }
    return achou;
  }

  function corregoPerto(p) {
    const folga = 0.03; // ~3 km: córrego mais longe que isso não entra na ficha
    let melhor = null;
    for (const c of corregos) {
      const [x0, y0, x1, y1] = c.caixa;
      if (p[0] < x0 - folga || p[0] > x1 + folga || p[1] < y0 - folga || p[1] > y1 + folga) continue;
      for (let i = 1; i < c.pts.length; i++) {
        const d = distSegM(p, c.pts[i - 1], c.pts[i]);
        if (!melhor || d < melhor.d) melhor = { nome: c.nome, d };
      }
    }
    return melhor;
  }

  function pontosPerto(p, raio = 2000) {
    return OA.D.areas.map((a) => ({ a, d: distM(p, OA.posicao(a.id) || a.pos) }))
      .filter((x) => x.d <= raio).sort((x, y) => x.d - y.d).slice(0, 4);
  }

  function lugaresPerto(p, raio = 1000) {
    return (OA.exposicao?.features || []).map((f) => ({ f, d: distM(p, f.geometry.coordinates) }))
      .filter((x) => x.d <= raio).sort((x, y) => x.d - y.d);
  }

  // ---------- Ficha da região ----------
  const TEXTO_CLASSE = {
    fundo: { selo: "Fundo de vale", texto: "Esta região fica até 2 metros acima do córrego mais próximo. Numa cheia, a água chega aqui primeiro." },
    beira: { selo: "Beira de vale", texto: "Esta região fica de 2 a 5 metros acima do córrego mais próximo. Numa cheia grande, a água pode chegar aqui." },
    fora: { selo: "Fora das manchas", texto: "Esta região não caiu no fundo nem na beira de vale da triagem. Isso não garante que a rua não alaga: bueiro entupido e enxurrada alagam ruas longe de córrego." },
  };

  function fichaRegiao(lng, lat, { titulo, lugar } = {}) {
    if (!OA) return;
    const p = [lng, lat];
    const fora = lng < CAIXA.oeste || lng > CAIXA.leste || lat < CAIXA.sul || lat > CAIXA.norte;
    if (fora) {
      OA.ficha.innerHTML = `<h2 class="ficha-titulo" tabindex="-1">Fora da área do mapa</h2>
        <p>Por enquanto, o mapa cobre Goiânia e as cidades em volta. O código é aberto para levar a outras cidades.</p>`;
      focar();
      return;
    }
    const classe = classeEm(p) || "fora";
    const c = TEXTO_CLASSE[classe];
    const corrego = corregoPerto(p);
    const pontos = pontosPerto(p);
    const lugares = lugaresPerto(p);
    const chuva = window.ondeAlagaChuva;
    const nomeLugar = lugar ? `${lugar.tipo === "escola" ? "Escola" : "Unidade de saúde"}${lugar.nome ? `: ${lugar.nome}` : " sem nome no mapa"}` : "";

    OA.ficha.innerHTML = `
      <p class="selos"><span class="selo-grau regiao-${classe}">${c.selo}</span><span class="selo-tipo">Triagem de terreno</span></p>
      <h2 class="ficha-titulo" tabindex="-1">${esc(titulo || nomeLugar || "Região deste ponto")}</h2>
      ${lugar && titulo ? `<p class="bairro">${esc(nomeLugar)}</p>` : ""}
      <p>${c.texto}</p>
      ${classe === "fora" && pontos[0] && pontos[0].d <= 300 ? `<p class="plano">Mesmo assim, um ponto que já alagou fica a ${fmtM(pontos[0].d)} daqui. A triagem de terreno não vê esse tipo de alagamento.</p>` : ""}
      ${corrego ? `<p>O córrego com nome mais perto é o <strong>${esc(corrego.nome)}</strong>, a cerca de ${fmtM(corrego.d)}.</p>` : ""}
      <h3>Pontos que já alagaram perto daqui</h3>
      ${pontos.length
        ? `<ul class="perto">${pontos.map(({ a, d }) => `<li><button type="button" data-abrir="${esc(a.id)}"><span class="bola" style="background:${OA.CORES[a.grau]}"></span><span>${esc(a.nome.pt || a.nome)}<small>${OA.T[a.grau]} · ${fmtM(d)}</small></span></button></li>`).join("")}</ul>`
        : `<p>Nenhum dos ${OA.D.areas.length} pontos conhecidos fica a menos de 2 km. A lista oficial tem 134 pontos, mas sem coordenadas públicas.</p>`}
      ${lugares.length ? `<h3>Em área baixa, a menos de 1 km</h3>
        <p>${contar(lugares, "escola", "escola", "escolas")}${lugares.some((x) => x.f.properties.tipo === "escola") && lugares.some((x) => x.f.properties.tipo === "saude") ? " e " : ""}${contar(lugares, "saude", "unidade de saúde", "unidades de saúde")}, pelo OpenStreetMap.</p>` : ""}
      ${chuva ? `<p class="chuva-ficha">Chuva prevista para as próximas 24 horas: até <strong>${chuva.max.toLocaleString("pt-BR")} mm</strong> numa hora. <a href="#chuva-hoje">Ver previsão ↓</a></p>` : ""}
      <div class="alerta-sms">
        <strong class="alerta-titulo">Receba os alertas da Defesa Civil</strong>
        <p>Mande o CEP por SMS para o <strong>40199</strong>. É grátis. <a href="https://www.gov.br/mdr/pt-br/assuntos/protecao-e-defesa-civil/alertas-de-desastres-2" rel="noopener" target="_blank">Como funciona</a></p>
      </div>
      <p class="aviso">Triagem com um modelo de terreno aberto de 30 metros. Mostra onde olhar. Não diz que uma rua alaga e não substitui os mapas oficiais. Em emergência, ligue 193. <a href="#como-funciona">Como funciona ↓</a></p>
      <p class="acoes-ficha"><a href="#mapa" class="voltar">Voltar ao mapa ↑</a></p>`;
    OA.ficha.querySelectorAll("[data-abrir]").forEach((b) => b.addEventListener("click", () => OA.abrir(b.dataset.abrir)));
    pinar(p);
    focar();
  }

  function contar(lista, tipo, um, varios) {
    const n = lista.filter((x) => x.f.properties.tipo === tipo).length;
    return n ? `${n} ${n === 1 ? um : varios}` : "";
  }

  function focar() {
    if (matchMedia("(max-width: 899px)").matches) OA.ficha.scrollIntoView({ behavior: "smooth", block: "start" });
    OA.ficha.querySelector(".ficha-titulo")?.focus({ preventScroll: true });
  }

  function pinar(p, voar = false) {
    if (!marcador) {
      const el = document.createElement("div");
      el.className = "pino";
      el.setAttribute("aria-hidden", "true");
      marcador = new maplibregl.Marker({ element: el, anchor: "bottom" });
    }
    marcador.setLngLat(p).addTo(OA.map);
    if (voar) OA.map.easeTo({ center: p, zoom: Math.max(OA.map.getZoom(), 14), duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 900 });
  }

  // ---------- Busca de endereço (Nominatim) ----------
  let ultimoPedido = 0;
  async function buscar(q) {
    const chave = `onde-alaga:busca:${q.toLowerCase()}`;
    try { const salvo = sessionStorage.getItem(chave); if (salvo) return JSON.parse(salvo); } catch {}
    const espera = 1100 - (Date.now() - ultimoPedido);
    if (espera > 0) await new Promise((r) => setTimeout(r, espera));
    ultimoPedido = Date.now();
    const params = new URLSearchParams({
      q, format: "jsonv2", limit: "5", countrycodes: "br", bounded: "1", "accept-language": "pt-BR",
      viewbox: `${CAIXA.oeste},${CAIXA.norte},${CAIXA.leste},${CAIXA.sul}`,
    });
    const r = await fetch(`${NOMINATIM}?${params}`, { headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error(r.status);
    const lista = (await r.json()).map((x) => ({ nome: x.display_name, lng: Number(x.lon), lat: Number(x.lat) }));
    try { sessionStorage.setItem(chave, JSON.stringify(lista)); } catch {}
    return lista;
  }

  const nomeCurto = (nome) => nome.split(",").slice(0, 3).join(",").trim();

  function irPara(r) {
    saida.innerHTML = "";
    pinar([r.lng, r.lat], true);
    OA.marcar(null);
    fichaRegiao(r.lng, r.lat, { titulo: nomeCurto(r.nome) });
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = campo.value.trim();
    if (q.length < 3) return;
    const botao = form.querySelector('button[type="submit"]');
    botao.disabled = true;
    saida.innerHTML = `<p>Procurando…</p>`;
    try {
      // Sem cidade no texto, a busca ganha "Goiânia" para não achar a rua de mesmo nome em outra cidade.
      const temCidade = /goi[aâ]nia|aparecida|senador canedo|trindade|goianira|nerópolis|neropolis|hidrolândia|hidrolandia|abadia|bela vista|guapó|guapo|caldazinha|terezópolis|terezopolis|bonfinópolis|bonfinopolis|inhumas|brazabrantes|nova veneza|santo antônio de goiás|santo antonio de goias|goianápolis|goianapolis/i.test(q);
      let lista = await buscar(temCidade ? q : `${q}, Goiânia`);
      if (!lista.length && !temCidade) lista = await buscar(q);
      if (!window.ondeAlaga) { saida.innerHTML = `<p>O mapa ainda está carregando. Tente de novo em alguns segundos.</p>`; return; }
      if (!lista.length) {
        saida.innerHTML = `<p>Não achei esse endereço em Goiânia e região. Tente o nome da rua com o bairro, ou toque no mapa.</p>`;
      } else if (lista.length === 1) {
        irPara(lista[0]);
      } else {
        saida.innerHTML = `<p>Qual destes?</p><ul class="opcoes-busca">${lista.map((r, i) => `<li><button type="button" class="opcao" data-i="${i}">${esc(nomeCurto(r.nome))}</button></li>`).join("")}</ul>`;
        saida.querySelectorAll("[data-i]").forEach((b) => b.addEventListener("click", () => irPara(lista[Number(b.dataset.i)])));
      }
    } catch {
      saida.innerHTML = `<p>A busca de endereço não respondeu agora. Tente de novo, ou toque no mapa.</p>`;
    } finally {
      botao.disabled = false;
    }
  });

  botaoLocal?.addEventListener("click", () => {
    if (!navigator.geolocation) { saida.innerHTML = `<p>Este navegador não dá a localização. Busque o endereço ou toque no mapa.</p>`; return; }
    saida.innerHTML = `<p>Pegando a localização…</p>`;
    navigator.geolocation.getCurrentPosition(
      (pos) => irPara({ nome: "Onde você está", lng: pos.coords.longitude, lat: pos.coords.latitude }),
      () => { saida.innerHTML = `<p>Não deu para pegar a localização. Busque o endereço ou toque no mapa.</p>`; },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  });

  // ---------- Eventos do mapa ----------
  window.addEventListener("onde-alaga:ponto", (e) => {
    const { lng, lat, lugar, local } = e.detail;
    fichaRegiao(lng, lat, { titulo: local ? "Onde você está" : "", lugar });
  });
  if (window.ondeAlaga) preparar();
  else window.addEventListener("onde-alaga:pronto", preparar, { once: true });
  // ---------- Quem fica em área baixa (lista do robô de dados) ----------
  const blocoExposicao = document.getElementById("exposicao");
  if (blocoExposicao) {
    const pegar = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    Promise.all([pegar("dados/exposicao.json"), pegar("dados/exposicao.geojson")]).then(([resumo, pontos]) => {
      const lista = (pontos?.features || []).filter((f) => f.properties.goiania && f.properties.nome);
      if (!resumo || !lista.length) return;
      const ordem = { fundo: 0, beira: 1 };
      lista.sort((a, b) => ordem[a.properties.classe] - ordem[b.properties.classe] || a.properties.tipo.localeCompare(b.properties.tipo) || a.properties.nome.localeCompare(b.properties.nome, "pt-BR"));
      const data = new Date(`${resumo.data}T12:00:00`).toLocaleDateString("pt-BR");
      const total = resumo.goiania.total.escola + resumo.goiania.total.saude;
      blocoExposicao.innerHTML = `
        <h3>Escolas e hospitais em área baixa</h3>
        <p>O OpenStreetMap tem ${total} escolas e unidades de saúde em Goiânia. Destas, ${lista.length} ficam no fundo ou na beira de vale da triagem:</p>
        <ul class="lista-exposicao">${lista.map((f) => `<li><span class="bola ${f.properties.tipo === "escola" ? "escola" : "saude"}"></span><span>${esc(f.properties.nome)}<small>${f.properties.tipo === "escola" ? "Escola" : "Saúde"} · ${f.properties.classe === "fundo" ? "fundo de vale" : "beira de vale"}</small></span></li>`).join("")}</ul>
        <p class="fontes">Conta nossa, de ${data}: escolas e unidades de saúde do OpenStreetMap cruzadas com a triagem de terreno. O OpenStreetMap não tem todos os lugares da cidade, então a lista é um piso. O modelo de terreno soma a altura dos prédios, o que também puxa a conta para baixo. <button type="button" class="link-ficha" id="ver-exposicao">Ver no mapa</button></p>`;
      blocoExposicao.hidden = false;
      document.getElementById("ver-exposicao").addEventListener("click", () => {
        const chip = document.querySelector('[data-camada="exposicao"]');
        if (chip && chip.getAttribute("aria-pressed") !== "true") chip.click();
        document.getElementById("mapa").scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });
  }

  window.ondeAlagaRegiao = { fichaRegiao, classeEm: (p) => classeEm(p), corregoPerto: (p) => corregoPerto(p) };
})();
