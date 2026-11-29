// Teste de fumaça: abre a página no tamanho de um celular e de um computador, busca um CEP e confere
// que a ficha abre com o botão do SMS 40199, que não há erro de JavaScript e que a página não rola de lado.
// Os serviços de fora (mapa de fundo, ViaCEP, OpenStreetMap, previsão) são simulados, para o teste não
// depender da rede. Uso: npm i --no-save playwright && npx playwright install chromium && node testes/fumaca.mjs
import { chromium, devices } from "playwright";
import { createServer } from "node:http";
import { createReadStream, existsSync } from "node:fs";
import { extname, join } from "node:path";

const raiz = new URL("../site/", import.meta.url).pathname;
const tipos = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".geojson": "application/json", ".svg": "image/svg+xml" };
const srv = createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  const f = join(raiz, p);
  if (!existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": tipos[extname(f)] || "application/octet-stream" });
  createReadStream(f).pipe(r);
}).listen(8123);

const falhas = [];
const browser = await chromium.launch();
for (const [nome, opts] of [["celular", devices["iPhone 13"]], ["computador", { viewport: { width: 1280, height: 900 } }]]) {
  const ctx = await browser.newContext(opts);
  const pg = await ctx.newPage();
  const erros = [];
  pg.on("pageerror", (e) => erros.push(e.message));
  await pg.route(/openfreemap|tile\.openstreetmap|fonts\.g/, (r) => r.abort());
  await pg.route(/viacep/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ cep: "74083-010", logradouro: "Avenida 90", bairro: "Setor Sul", localidade: "Goiânia", uf: "GO" }) }));
  await pg.route(/nominatim/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify([{ display_name: "Avenida 90, Setor Sul, Goiânia, Goiás, Brasil", lon: "-49.2557", lat: "-16.7063" }]) }));
  await pg.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  await pg.goto("http://localhost:8123/");
  await pg.waitForFunction(() => window.ondeAlaga, null, { timeout: 30000 });
  await pg.fill("#campo-busca", "74083-010");
  await pg.click("#form-busca button[type=submit]");
  await pg.waitForSelector("#ficha a.sms", { timeout: 15000 });
  const sms = await pg.locator("#ficha a.sms").getAttribute("href");
  const [largura, tela] = await pg.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  if (!sms.includes("40199") || !sms.includes("74083010")) falhas.push(`${nome}: SMS errado (${sms})`);
  if (largura > tela) falhas.push(`${nome}: rola de lado (${largura} > ${tela})`);
  if (await pg.locator("[data-voltar-site]:visible").count()) falhas.push(`${nome}: faixa de voltar apareceu sem vir do site`);
  if (erros.length) falhas.push(`${nome}: erros de JavaScript: ${erros.join(" | ")}`);
  console.log(`${nome}: ok=${!falhas.some((f) => f.startsWith(nome))} sms=${sms} largura=${largura}/${tela}`);
  await ctx.close();
}
// Faixa de voltar: aparece só para quem veio de gabriel-rodrigues.com, some da URL e segue na aba.
{
  const ctx = await browser.newContext(devices["iPhone 13"]);
  const pg = await ctx.newPage();
  await pg.route(/openfreemap|tile\.openstreetmap|fonts\.g|open-meteo/, (r) => r.abort());
  await pg.goto("http://localhost:8123/?de=gr-en");
  const faixa = pg.locator(".voltar-site");
  const rodape = pg.locator(".voltar-site-rodape");
  if (!(await faixa.isVisible())) falhas.push("voltar: não apareceu com ?de=gr-en");
  if ((await faixa.getAttribute("href")) !== "https://gabriel-rodrigues.com/en/projetos/cidade-esponja/") falhas.push("voltar: link errado em inglês");
  if (pg.url().includes("de=")) falhas.push("voltar: ?de= ficou na URL");
  if (!(await rodape.isVisible()) || (await rodape.getAttribute("href")) !== "https://gabriel-rodrigues.com/en/projetos/cidade-esponja/") falhas.push("voltar: rodapé sem o link em inglês");
  await pg.reload();
  if (!(await faixa.isVisible())) falhas.push("voltar: sumiu ao recarregar a aba");
  const pg2 = await ctx.newPage();
  await pg2.goto("http://localhost:8123/", { referer: "https://gabriel-rodrigues.com/" });
  if (!(await pg2.locator(".voltar-site").isVisible()) || !(await pg2.locator(".voltar-site-rodape").isVisible())) falhas.push("voltar: não apareceu vindo do domínio");
  console.log(`voltar: ok=${!falhas.some((f) => f.startsWith("voltar"))}`);
  await ctx.close();
}
await browser.close();
srv.close();
if (falhas.length) { console.error(falhas.join("\n")); process.exit(1); }
