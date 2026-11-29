// Onde alaga? Roteiro guiado interativo em 4 passos + suporte progressivo a clipes curtos (Google Flow).
// Tudo em JavaScript puro, respeitando prefers-reduced-motion e sem quebrar o foco na busca por CEP.
(() => {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const reduzido = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- 1. Roteiro guiado em 4 passos ----------
  const PASSOS = [
    {
      id: "impacto",
      etapa: "Passo 1 de 4 · O problema em números",
      titulo: "81 mil pessoas moram a até 500 m dos pontos que já alagaram",
      texto: "Goiânia saltou de 20 pontos de alagamento em 2010 para 134 em 2025. Cruzamos os 21 pontos com fonte pública com o Censo 2022 (IBGE) e o CNES: são 81.200 moradores, 46 unidades de saúde e 18 escolas no entorno.",
      camadas: { pontos: true, risco: true, agua: true, exposicao: true, analise: false },
      acao: (OA) => {
        OA.marcar(null);
        OA.fichaInicio();
        OA.map.easeTo({ center: [-49.265, -16.685], zoom: 11.4, duration: reduzido() ? 0 : 900 });
      },
      alvo: "#bloco-mapa",
    },
    {
      id: "marginal",
      etapa: "Passo 2 de 4 · Ponto crítico",
      titulo: "Marginal Botafogo: 2 mortes, 25 a 35 mm fecham a pista",
      texto: "Abrimos a ficha real da Marginal no viaduto Jamel Cecílio: histórico de temporais, 6.620 moradores no entorno, o plano oficial de R$ 400 milhões e alternativas comparadas com cidades que abriram seus córregos.",
      camadas: { pontos: true, risco: true, agua: true, exposicao: true, analise: false },
      acao: (OA) => {
        OA.abrir("marginal-jamel", true);
        OA.map.easeTo({ center: OA.posicao("marginal-jamel") || [-49.247, -16.696], zoom: 13.8, duration: reduzido() ? 0 : 950 });
      },
      alvo: "#bloco-mapa",
    },
    {
      id: "validacao",
      etapa: "Passo 3 de 4 · O que não funcionou",
      titulo: "Por que o satélite de 30 m não acerta onde a rua alaga",
      texto: "Ligamos agora a camada azul de terreno baixo (Copernicus GLO-30). Testamos esse modelo e o FABDEM contra os 21 pontos reais: só 1 caiu dentro da mancha. Enxurrada urbana depende de bueiro e galeria — por isso abrir o LiDAR de 12 cm e as coordenadas da Defesa Civil é insubstituível.",
      camadas: { pontos: true, risco: true, agua: true, exposicao: false, analise: true },
      acao: (OA) => {
        OA.marcar(null);
        OA.map.easeTo({ center: [-49.262, -16.695], zoom: 12.1, duration: reduzido() ? 0 : 950 });
      },
      alvo: "#bloco-mapa",
    },
    {
      id: "simulador",
      etapa: "Passo 4 de 4 · Simulador e escala Brasil",
      titulo: "Faça chover na Marginal e compare com o parque-piloto",
      texto: "Abaixo do mapa, o simulador testa 45 mm de chuva em uma hora nos cenários Hoje, Plano oficial + parque-piloto (inspirado em Seul, Cingapura e Copenhague) e Pista elevada. O mesmo pipeline de dados já rodou em Anápolis e Porto Alegre.",
      camadas: { pontos: true, risco: true, agua: true, exposicao: false, analise: false },
      acao: () => {
        const btnHoje = document.querySelector('[data-cenario="hoje"]');
        if (btnHoje) btnHoje.click();
        const faixa = document.getElementById("chuva");
        if (faixa) {
          faixa.value = "45";
          faixa.dispatchEvent(new Event("input", { bubbles: true }));
        }
      },
      alvo: "#cenarios",
    },
  ];

  function definirCamadas(desejado) {
    for (const [camada, ligar] of Object.entries(desejado)) {
      const b = document.querySelector(`[data-camada="${camada}"]`);
      if (!b || b.hidden) continue;
      const atual = b.getAttribute("aria-pressed") === "true";
      if (atual !== ligar) b.click();
    }
  }

  let indice = -1;
  const painel = document.getElementById("tour-painel");
  const btnAbrir = document.getElementById("abrir-tour");

  function renderizar() {
    if (!painel) return;
    if (indice < 0) {
      painel.hidden = true;
      btnAbrir?.setAttribute("aria-expanded", "false");
      return;
    }
    const p = PASSOS[indice];
    painel.hidden = false;
    btnAbrir?.setAttribute("aria-expanded", "true");
    painel.innerHTML = `
      <div class="tour-topo">
        <span class="tour-etapa">${esc(p.etapa)}</span>
        <div class="tour-pontos" role="tablist" aria-label="Etapas do roteiro">
          ${PASSOS.map((x, i) => `<button type="button" class="tour-ponto" data-tour-ir="${i}" aria-label="${esc(x.etapa)}" aria-current="${i === indice ? "step" : "false"}">${i + 1}</button>`).join("")}
        </div>
        <button type="button" class="tour-fechar" data-tour-fechar aria-label="Fechar roteiro guiado">Fechar ✕</button>
      </div>
      <h3 class="tour-titulo">${esc(p.titulo)}</h3>
      <p class="tour-texto">${esc(p.texto)}</p>
      <div class="tour-acoes">
        <button type="button" class="botao secundario" data-tour-ant ${indice === 0 ? "disabled" : ""}>← Anterior</button>
        ${indice < PASSOS.length - 1
          ? `<button type="button" class="botao" data-tour-prox>Próximo passo →</button>`
          : `<a class="botao" href="#brasil" data-tour-fechar>Ver escala no Brasil ↓</a>`}
      </div>`;

    painel.querySelector("[data-tour-fechar]")?.addEventListener("click", () => { indice = -1; renderizar(); });
    painel.querySelectorAll("[data-tour-fechar]").forEach((el) => el.addEventListener("click", () => { indice = -1; renderizar(); }));
    painel.querySelector("[data-tour-ant]")?.addEventListener("click", () => irPara(indice - 1));
    painel.querySelector("[data-tour-prox]")?.addEventListener("click", () => irPara(indice + 1));
    painel.querySelectorAll("[data-tour-ir]").forEach((b) => b.addEventListener("click", () => irPara(Number(b.dataset.tourIr))));
  }

  function irPara(n) {
    if (n < 0 || n >= PASSOS.length) return;
    indice = n;
    const p = PASSOS[indice];
    renderizar();
    definirCamadas(p.camadas);
    if (window.ondeAlaga) p.acao(window.ondeAlaga);
    const destino = document.querySelector(p.alvo);
    if (destino) {
      destino.scrollIntoView({ behavior: reduzido() ? "auto" : "smooth", block: "start" });
    }
  }

  btnAbrir?.addEventListener("click", () => {
    if (indice >= 0) { indice = -1; renderizar(); }
    else irPara(0);
  });

  // Exposto para testes e gravação automatizada da demo
  window.ondeAlagaTour = { irPara, fechar: () => { indice = -1; renderizar(); }, passos: PASSOS };

  // ---------- 2. Mídia leve progressiva (clipes WebM/poster do Google Flow quando presentes) ----------
  fetch("dados/midia.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((m) => {
      if (!m || typeof m !== "object") return;
      document.querySelectorAll("[data-flow-slot]").forEach((el) => {
        const item = m[el.dataset.flowSlot];
        if (!item || (!item.video && !item.poster)) return;
        const fig = document.createElement("figure");
        fig.className = "flow-midia";
        if (item.video && !reduzido()) {
          fig.innerHTML = `<video autoplay muted loop playsinline preload="metadata"${item.poster ? ` poster="${esc(item.poster)}"` : ""} aria-label="${esc(item.alt || "")}"><source src="${esc(item.video)}" type="${item.video.endsWith(".webm") ? "video/webm" : "video/mp4"}"></video>`;
        } else if (item.poster) {
          fig.innerHTML = `<img src="${esc(item.poster)}" alt="${esc(item.alt || "")}" loading="lazy">`;
        }
        el.prepend(fig);
      });
    })
    .catch(() => {});

  // ---------- 3. Player de vídeo no próprio site (<dialog> com youtube-nocookie) ----------
  let janelaVideo, telaVideo, linkFora;
  function abrirVideo(id, urlOriginal) {
    if (!janelaVideo) {
      janelaVideo = document.createElement("dialog");
      janelaVideo.className = "video-curto-janela";
      janelaVideo.setAttribute("aria-label", "Vídeo de demonstração no YouTube");
      janelaVideo.innerHTML =
        '<div class="caixa"><div class="tela widescreen"></div><div class="acoes">' +
        '<button type="button" class="fechar">Fechar vídeo</button>' +
        '<a class="fora" rel="noopener" target="_blank">Abrir no YouTube</a></div></div>';
      telaVideo = janelaVideo.querySelector(".tela");
      linkFora = janelaVideo.querySelector(".fora");
      janelaVideo.querySelector(".fechar").addEventListener("click", () => janelaVideo.close());
      janelaVideo.addEventListener("click", (e) => {
        if (e.target === janelaVideo) janelaVideo.close();
      });
      janelaVideo.addEventListener("close", () => {
        telaVideo.replaceChildren();
      });
      document.body.append(janelaVideo);
    }
    const iframe = document.createElement("iframe");
    iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&playsinline=1&rel=0`;
    iframe.title = "Demonstração do Onde alaga?";
    iframe.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    telaVideo.replaceChildren(iframe);
    linkFora.href = urlOriginal;
    janelaVideo.showModal();
  }

  document.addEventListener("click", (e) => {
    const link = e.target.closest("a.video-curto[data-video-id]");
    if (!link || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    if (typeof HTMLDialogElement !== "function") return;
    e.preventDefault();
    abrirVideo(link.dataset.videoId, link.href);
  });

  // ---------- 4. Toque no ícone/logo: a água sobe e alaga a palavra "alaga" até o topo ----------
  let timerAlagar = 0;
  const marca = document.querySelector("a.marca");
  marca?.addEventListener("click", (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (window.scrollY > 10) {
      window.scrollTo({ top: 0, behavior: reduzido() ? "auto" : "smooth" });
    }
    const logo = marca.querySelector(".logo");
    const alvos = document.querySelectorAll(".marca-destaque, h1 .destaque");
    logo?.removeAttribute("data-anima");
    alvos.forEach((el) => el.removeAttribute("data-alagando"));
    // Força reflow para reiniciar a animação a cada clique
    void marca.offsetWidth;
    logo?.setAttribute("data-anima", "");
    alvos.forEach((el) => el.setAttribute("data-alagando", ""));
    clearTimeout(timerAlagar);
    timerAlagar = window.setTimeout(() => {
      logo?.removeAttribute("data-anima");
      alvos.forEach((el) => el.removeAttribute("data-alagando"));
    }, 2300);
  });
})();
