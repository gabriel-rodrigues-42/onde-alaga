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
  const fmtM = (d) => (d < 100 ? "menos de 100 m" : d < 1000 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`);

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
    montarAtalhos();
  }

  // Atalhos para quem não conhece Goiânia: os pontos mais críticos, com nome curto, abrem a ficha do ponto.
  const ATALHOS = { "marginal-jamel": "Marginal Botafogo", "vila-redencao": "Vila Redenção", "av-90-areiao": "Avenida 90", "setor-sul": "Setor Sul", "jardim-america": "Jardim América", "marginal-anhanguera": "Marginal na Anhanguera" };
  // Botões dos atalhos: os mesmos na caixa de baixo da busca e no aviso de localização fora da área.
  function botoesAtalho() {
    return Object.keys(ATALHOS).map((id) => OA.D.areas.find((a) => a.id === id)).filter(Boolean)
      .map((a) => `<li><button type="button" class="chip" data-atalho="${esc(a.id)}"><span class="bola" style="background:${OA.CORES[a.grau]}"></span>${esc(ATALHOS[a.id])}</button></li>`).join("");
  }
  // Abre o ponto e leva a pessoa até o mapa, já centrado nele (no computador o mapa fica abaixo da dobra).
  function abrirAtalho(id) {
    OA.abrir(id);
    const suave = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    requestAnimationFrame(() => document.getElementById("mapa").scrollIntoView({ behavior: suave, block: "start" }));
  }
  function montarAtalhos() {
    const caixa = document.getElementById("atalhos");
    if (!caixa) return;
    const html = botoesAtalho();
    if (!html) return;
    caixa.querySelector("ul").innerHTML = html;
    caixa.hidden = false;
  }
  // Um só ouvinte para os atalhos de qualquer lugar da busca.
  document.querySelector(".busca")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-atalho]");
    if (b && OA) abrirAtalho(b.dataset.atalho);
  });
  function semLocal(msg) {
    saida.innerHTML = `<div class="sem-local" role="status"><p><strong>${msg}</strong></p>${OA ? `<p>Escolha um dos pontos mais críticos de Goiânia para ver como funciona:</p><ul class="chips">${botoesAtalho()}</ul>` : ""}</div>`;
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
  // Taxa de acerto da triagem, medida por validacao/ev.py (pontos dentro das manchas, de 21). Ver README.
  const ACERTO = "1";
  const TEXTO_CLASSE = {
    fundo: { texto: "Pelo modelo de terreno de 30 metros, esta região fica até 2 metros acima do córrego mais próximo (fundo de vale)." },
    beira: { texto: "Pelo modelo de terreno de 30 metros, esta região fica de 2 a 5 metros acima do córrego mais próximo (beira de vale)." },
    fora: { texto: "O modelo de terreno de 30 metros não marcou esta região como baixa." },
  };

  function fichaRegiao(lng, lat, { titulo, lugar, cep } = {}) {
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
    const perto = pontos[0] && pontos[0].d <= 500;
    const nomeLugar = lugar ? `${lugar.detalhe || (lugar.tipo === "escola" ? "Escola" : "Unidade de saúde")}${lugar.nome ? `: ${lugar.nome}` : " sem nome no mapa"}` : "";
    const moradores = perto && POP?.por_ponto?.[pontos[0].a.id];

    OA.ficha.innerHTML = `
      <p class="selos">${perto
        ? `<span class="selo-grau regiao-fundo">Alagou a ${fmtM(pontos[0].d)}</span>`
        : `<span class="selo-grau regiao-fora">Sem registro a menos de 500 m</span>`}</p>
      <h2 class="ficha-titulo" tabindex="-1">${esc(titulo || nomeLugar || "Região deste ponto")}</h2>
      ${lugar && titulo ? `<p class="bairro">${esc(nomeLugar)}</p>` : ""}
      <h3>Pontos que já alagaram perto daqui</h3>
      ${pontos.length
        ? `<ul class="perto">${pontos.map(({ a, d }) => `<li><button type="button" data-abrir="${esc(a.id)}"><span class="bola" style="background:${OA.CORES[a.grau]}"></span><span>${esc(a.nome.pt || a.nome)}<small>${OA.T[a.grau]} · ${fmtM(d)}</small></span></button></li>`).join("")}</ul>`
        : `<p>Nenhum dos ${OA.D.areas.length} pontos conhecidos fica a menos de 2 km. A lista oficial tem 134 pontos, mas sem coordenadas públicas. Não ter registro aqui não quer dizer que não alaga.</p>`}
      ${moradores ? `<p>Cerca de <strong>${moradores.toLocaleString("pt-BR")} pessoas</strong> moram a até ${POP.raio} metros desse ponto (IBGE, Censo 2022).</p>` : ""}
      ${lugares.length ? `<h3>Escolas e saúde a menos de 1 km</h3>
        <p>${contar(lugares, "escola", "escola", "escolas")}${lugares.some((x) => x.f.properties.tipo === "escola") && lugares.some((x) => x.f.properties.tipo === "saude") ? " e " : ""}${contar(lugares, "saude", "unidade de saúde", "unidades de saúde")} que ficam perto de um ponto que alagou. Saúde pelo CNES, escolas pelo OpenStreetMap.</p>` : ""}
      ${chuva ? `<p class="chuva-ficha">Chuva prevista para as próximas 24 horas: até <strong>${chuva.max.toLocaleString("pt-BR")} mm</strong> numa hora. <a href="#chuva-hoje">Ver previsão ↓</a></p>` : ""}
      <div class="alerta-sms">
        <strong class="alerta-titulo">Receba os alertas da Defesa Civil</strong>
        ${cep
          ? `<p>Um toque abre o SMS para o 40199 já com o CEP ${fmtCep(cep)}. É grátis.</p><p><a class="botao sms" href="sms:40199?&body=${cep}">Receber alertas deste CEP</a></p>`
          : `<p>Mande o CEP por SMS para o <strong>40199</strong>. É grátis. Busque pelo CEP aqui em cima e o SMS sai pronto.</p>`}
        <p class="fontes"><a href="https://www.gov.br/mdr/pt-br/assuntos/protecao-e-defesa-civil/alertas-de-desastres-2" rel="noopener" target="_blank">Como funciona o alerta da Defesa Civil</a></p>
      </div>
      <details class="depois-chuva"><summary>Depois que a água baixar</summary>
        <p>Evite andar na água e na lama da enchente. Elas podem ter urina de rato, que transmite a leptospirose.</p>
        <p>Febre, dor de cabeça e dor na batata da perna até 30 dias depois do contato: procure a unidade de saúde e conte que teve contato com enchente.</p>
        <p class="fontes"><a href="https://www.gov.br/saude/pt-br/assuntos/saude-de-a-a-z/l/leptospirose" rel="noopener" target="_blank">Ministério da Saúde: leptospirose</a></p>
      </details>
      <h3>Terreno</h3>
      <p>${c.texto}${corrego ? ` O córrego com nome mais perto é o <strong>${esc(corrego.nome)}</strong>, a cerca de ${fmtM(corrego.d)}.` : ""}</p>
      <p class="aviso">Testamos esse modelo contra os 21 pontos que já alagaram: ele acertou só ${ACERTO}. Quase todo alagamento em Goiânia é enxurrada de rua, e o satélite não vê bueiro nem galeria. Use como contexto, não como previsão. Em emergência, ligue 193. <a href="#como-funciona">Como funciona ↓</a></p>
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
  const fmtCep = (c) => `${c.slice(0, 5)}-${c.slice(5)}`;

  // CEP: o ViaCEP devolve rua, bairro e cidade; o Nominatim acha o ponto dessa rua.
  async function enderecoDoCep(cep) {
    const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
    if (!r.ok) throw new Error(r.status);
    const x = await r.json();
    if (x.erro) return null;
    return { rua: x.logradouro || "", bairro: x.bairro || "", cidade: x.localidade || "", uf: x.uf || "" };
  }

  function irPara(r, cep) {
    saida.innerHTML = "";
    pinar([r.lng, r.lat], true);
    OA.marcar(null);
    fichaRegiao(r.lng, r.lat, { titulo: cep ? `CEP ${fmtCep(cep)}${r.rotulo ? ` · ${r.rotulo}` : ""}` : nomeCurto(r.nome), cep });
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = campo.value.trim();
    if (q.length < 3) return;
    const botao = form.querySelector('button[type="submit"]');
    botao.disabled = true;
    saida.innerHTML = `<p>Procurando…</p>`;
    try {
      const soDigitos = q.replace(/\D/g, "");
      if (/^\d{5}-?\d{3}$/.test(q.replace(/\s/g, "")) && soDigitos.length === 8) {
        const end = await enderecoDoCep(soDigitos);
        if (!end) { saida.innerHTML = `<p>Não achei esse CEP. Confira os números ou busque pelo nome da rua.</p>`; return; }
        if (end.uf !== "GO") { saida.innerHTML = `<p>Esse CEP é de ${esc(end.cidade)} (${esc(end.uf)}). Por enquanto, o mapa cobre Goiânia e região.</p>`; return; }
        let lista = end.rua ? await buscar(`${end.rua}, ${end.bairro}, ${end.cidade}`) : [];
        if (!lista.length && end.rua) lista = await buscar(`${end.rua}, ${end.cidade}`);
        if (!lista.length) lista = await buscar(`${end.bairro || end.cidade}, ${end.cidade}`);
        if (!window.ondeAlaga) { saida.innerHTML = `<p>O mapa ainda está carregando. Tente de novo em alguns segundos.</p>`; return; }
        if (!lista.length) { saida.innerHTML = `<p>Achei o CEP (${esc([end.rua, end.bairro].filter(Boolean).join(", "))}), mas não o ponto no mapa. Toque no mapa perto de onde fica.</p>`; return; }
        irPara({ ...lista[0], rotulo: [end.rua, end.bairro].filter(Boolean).join(", ") }, soDigitos);
        return;
      }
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
    if (!navigator.geolocation) { semLocal("Este navegador não informa a localização."); return; }
    saida.innerHTML = `<p>Pegando a localização…</p>`;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { longitude: lng, latitude: lat } = pos.coords;
        const dentro = lng >= CAIXA.oeste && lng <= CAIXA.leste && lat >= CAIXA.sul && lat <= CAIXA.norte;
        if (!dentro) { semLocal("Você não está em Goiânia nem na região, então não há o que mostrar perto de você."); return; }
        if (!OA) { saida.innerHTML = `<p>O mapa ainda está carregando. Tente de novo em alguns segundos.</p>`; return; }
        irPara({ nome: "Onde você está", lng, lat });
      },
      () => semLocal("Não deu para saber onde você está."),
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
  // ---------- Quem mora e quem atende perto dos pontos (dados do robô) ----------
  let POP = null;
  const blocoExposicao = document.getElementById("exposicao");
  {
    const pegar = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    Promise.all([pegar("dados/exposicao.json"), pegar("dados/exposicao.geojson"), pegar("dados/populacao.json")]).then(([resumo, pontos, pop]) => {
      POP = pop;
      if (!blocoExposicao) return;
      const lista = (pontos?.features || []).filter((f) => f.properties.nome);
      const saude = lista.filter((f) => f.properties.tipo === "saude");
      const escolas = lista.filter((f) => f.properties.tipo === "escola");
      if (!pop && !lista.length) return;
      const n = (v) => v.toLocaleString("pt-BR");
      const pct = (v) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
      const ICONES = {
        gente: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 5a3 3 0 0 1 0 6M21 20c0-2.6-1.6-4.8-4-5.6"/>',
        saude: '<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/>',
      };
      const iconeNumero = (k) => `<span class="numero-icone"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONES[k]}</svg></span>`;
      const medidor = (p, leg) => `<div class="medidor" role="img" aria-label="${esc(leg)}"><span style="--p:${Math.max(p, 1.5).toFixed(1)}%"></span></div><p class="medidor-legenda" aria-hidden="true">${esc(leg)}</p>`;
      const item = (f) => `<li><span class="bola ${f.properties.tipo === "escola" ? "escola" : "saude"}"></span><span>${esc(f.properties.nome)}<small>${esc(f.properties.detalhe || "")} · ${f.properties.distancia != null ? `${n(f.properties.distancia)} m de` : "perto de"} ${esc((window.CIDADE_ESPONJA?.areas || []).find((a) => a.id === f.properties.ponto)?.nome.pt || "um ponto que alagou")}</small></span></li>`;
      const data = resumo ? new Date(`${resumo.data}T12:00:00`).toLocaleDateString("pt-BR") : "";
      blocoExposicao.innerHTML = `
        <h3>Quem mora e quem atende perto dos pontos que alagam</h3>
        ${pop ? `<div class="numeros"><div class="cartao numero" data-cor="roxo"><p class="numero-topo">${iconeNumero("gente")}Moradores perto</p><strong>${n(pop.perto_de_algum_ponto)}</strong><p class="numero-texto">pessoas moram a até ${pop.raio} metros de um dos ${pop.pontos} pontos conhecidos.</p>${medidor(pop.perto_de_algum_ponto / pop.moradores_municipio * 100, `${pct(pop.perto_de_algum_ponto / pop.moradores_municipio * 100)} dos ${n(pop.moradores_municipio)} moradores de Goiânia`)}<p class="fontes"><a href="https://www.ibge.gov.br/estatisticas/sociais/populacao/22827-censo-demografico-2022.html">IBGE, Censo 2022</a>, conta nossa</p></div>
          ${resumo ? `<div class="cartao numero" data-cor="verde"><p class="numero-topo">${iconeNumero("saude")}Saúde perto</p><strong>${saude.length}</strong><p class="numero-texto">unidades de saúde do SUS e particulares ficam a até ${resumo.raio} metros de um ponto que alagou: postos, UBS, policlínicas, UPAs e hospitais.</p>${resumo.goiania?.total?.saude ? medidor(saude.length / resumo.goiania.total.saude * 100, `${saude.length} de ${n(resumo.goiania.total.saude)} unidades de Goiânia (${pct(saude.length / resumo.goiania.total.saude * 100)})`) : ""}<p class="fontes"><a href="https://cnes.datasus.gov.br/">CNES, Ministério da Saúde</a></p></div>` : ""}</div>
          <p>O Serviço Geológico do Brasil contou 6.464 pessoas nos setores de risco mapeados em campo. A nossa conta é outra: mede quem mora em volta dos pontos que já alagaram, onde a rua fecha e a água entra no caminho de casa.</p>` : ""}
        ${saude.length ? `<details class="lista"><summary>Ver as ${saude.length} unidades de saúde</summary><ul class="lista-exposicao">${saude.map(item).join("")}</ul></details>` : ""}
        ${escolas.length ? `<details class="lista"><summary>Ver as ${escolas.length} escolas e creches</summary><ul class="lista-exposicao">${escolas.map(item).join("")}</ul></details>` : ""}
        <p class="fontes">Conta nossa${data ? `, de ${data}` : ""}. População: setores do Censo 2022, na proporção da área de cada setor dentro do raio, supondo moradores espalhados por igual. Saúde: cadastro oficial CNES. Escolas: OpenStreetMap, que não tem todas, então é um piso. As posições dos pontos são aproximadas, por isso o raio é de 500 metros. ${lista.length ? `<button type="button" class="link-ficha" id="ver-exposicao">Ver no mapa</button>` : ""}</p>`;
      blocoExposicao.hidden = false;
      document.getElementById("ver-exposicao")?.addEventListener("click", () => {
        const chip = document.querySelector('[data-camada="exposicao"]');
        if (chip && chip.getAttribute("aria-pressed") !== "true") chip.click();
        document.getElementById("mapa").scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });
  }

  // ---------- Outras cidades: o que os dados nacionais já dizem (robô de dados) ----------
  const blocoCidades = document.getElementById("outras-cidades");
  if (blocoCidades) {
    const pegar = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    Promise.all([pegar("dados/populacao.json"), pegar("dados/exposicao.json"), pegar("dados/cidades/anapolis.json"), pegar("dados/cidades/porto-alegre.json")]).then(([pop, expo, ...outras]) => {
      const cidades = outras.filter(Boolean);
      if (!cidades.length) return;
      const n = (v) => v.toLocaleString("pt-BR");
      const cartao = (c, extra) => `<li class="cartao"><h4>${esc(c.cidade)} (${esc(c.uf)})</h4>
        <dl><dt>${n(c.moradores)}</dt><dd>moradores</dd><dt>${n(c.setores)}</dt><dd>setores</dd><dt>${n(c.saude)}</dt><dd>unidades de saúde</dd></dl>
        ${extra}</li>`;
      const goiania = pop && expo ? cartao({ cidade: "Goiânia", uf: "GO", moradores: pop.moradores_municipio, setores: pop.setores || 0, saude: expo.goiania.total.saude },
        `<p class="falta">Com os ${pop.pontos} pontos: ${n(pop.perto_de_algum_ponto)} moradores e ${expo.goiania.perto.saude} unidades de saúde a até ${pop.raio} m.</p>`) : "";
      blocoCidades.innerHTML = `<ul class="lista-cidades">${goiania}${cidades.map((c) => cartao(c, `<p class="falta">Falta: a lista de pontos da Defesa Civil de ${esc(c.cidade)}.</p>`)).join("")}</ul>
        <p class="fontes">Rodado pelo robô de dados em ${new Date(`${cidades[0].data}T12:00:00`).toLocaleDateString("pt-BR")}, com o mesmo código de Goiânia. Moradores e setores: IBGE, Censo 2022. Unidades de saúde: CNES, dos mesmos tipos: postos, UBS, policlínicas, hospitais, prontos-socorros e UPAs.</p>`;
    });
  }

  window.ondeAlagaRegiao = { fichaRegiao, classeEm: (p) => classeEm(p), corregoPerto: (p) => corregoPerto(p) };
})();
