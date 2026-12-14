// Screenshots e checagens de navegador das matérias de fixture A2UI (#199), desktop e celular.
// Sobe o site com A2UI_FIXTURES=1 (ex.: `A2UI_FIXTURES=1 npx next dev -p 3002`) e rode:
//   node scripts/evals/a2ui-midia-shots.mjs   (EVAL_SITE padrão http://localhost:3002; EVAL_SHOTS pasta; EVAL_OUT=arquivo.json)
// As imagens da fixture (img.popcrash.com.br/fixtures/*) são geradas aqui com as dimensões do caso (sem rede).
// Checa: blocos de mídia no HTML do servidor (sem JS), sem rolagem lateral, CLS <= 0,1, toda imagem com alt e
// width/height, rádio troca a camada sem JS, slider aparece com JS, zoom abre e fecha com teclado.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { casos, materiaDoCaso } from './a2ui-fixtures.mjs';
import { splitContent, leaves } from '../a2ui.mjs';

const SITE = (process.env.EVAL_SITE || 'http://localhost:3002').replace(/\/+$/, '');
const SHOTS = process.env.EVAL_SHOTS || 'eval-shots/a2ui';
const CLS_MAX = 0.1;
const MIDIA = new Set(['ImagemAnotada', 'ComparacaoImagens', 'Camadas', 'Storyboard', 'Galeria', 'Trailer', 'Panorama', 'Quadrinhos', 'Audio', 'Modelo3D']);
const CLASSE = { ImagemAnotada: 'anotada', ComparacaoImagens: 'camadas', Camadas: 'camadas', Storyboard: 'storyboard', Galeria: 'galeria', Trailer: 'player', Panorama: 'panorama', Quadrinhos: 'camadas', Audio: 'audio', Modelo3D: 'modelo3d' };

let chromium;
try { ({ chromium } = await import('playwright')); } catch { throw new Error('instale o playwright: npm i -D playwright'); }
const browser = await chromium.launch({ channel: process.env.EVAL_CHROME_CHANNEL || 'chrome' }).catch(() => chromium.launch());
const VIEWPORTS = { desktop: { width: 1366, height: 900 }, celular: { width: 390, height: 844, isMobile: true, hasTouch: true } };
await mkdir(SHOTS, { recursive: true });

// Imagem de fixture: gradiente com o nome e as dimensões (as cores mudam por nome, para ver a troca de camada).
const CORES = ['#1d3557', '#6a040f', '#344e41', '#3a0ca3', '#7f5539', '#264653', '#5f0f40'];
async function imagem(nome, w, h) {
  const cor = CORES[[...nome].reduce((s, ch) => s + ch.charCodeAt(0), 0) % CORES.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${cor}"/><stop offset="1" stop-color="#111"/></linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/><g stroke="rgba(255,255,255,.15)">${Array.from({ length: 9 }, (_, i) => `<line x1="${(i + 1) * w / 10}" y1="0" x2="${(i + 1) * w / 10}" y2="${h}"/><line x1="0" y1="${(i + 1) * h / 10}" x2="${w}" y2="${(i + 1) * h / 10}"/>`).join('')}</g>
    <text x="50%" y="50%" font-family="sans-serif" font-size="${Math.round(Math.min(w, h) / 9)}" fill="#fff" text-anchor="middle">${nome}</text>
    <text x="50%" y="62%" font-family="sans-serif" font-size="${Math.round(Math.min(w, h) / 18)}" fill="#ddd" text-anchor="middle">${w}×${h}</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 70 }).toBuffer();
}

const todos = (await casos()).filter((c) => c.id.startsWith('midia'));
const report = [];
const totals = {};
for (const c of todos) {
  const m = await materiaDoCaso(c.id);
  const blocos = leaves(splitContent(m.content).blocks).map((b) => b.component);
  if (!blocos.some((b) => MIDIA.has(b))) continue;
  const dims = Object.fromEntries(Object.values(c.imagens || {}).map((a) => [a.url, a]));
  const url = `${SITE}/a2ui/fixtures/${c.id}`;
  // Sem JS: o conteúdo dos blocos está no HTML do servidor.
  const html = await (await fetch(url)).text();
  const ssr = blocos.every((b) => !MIDIA.has(b) || html.includes(`a2ui-${CLASSE[b]}`));
  for (const [nome, vp] of Object.entries(VIEWPORTS)) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, hasTouch: vp.hasTouch, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.route('https://img.popcrash.com.br/fixtures/**', async (route) => {
      const a = dims[route.request().url()];
      const n = route.request().url().split('/').pop().replace(/\.\w+$/, '');
      await route.fulfill({ contentType: 'image/jpeg', body: await imagem(n, a?.width || 1600, a?.height || 900) });
    });
    // Miniaturas dos provedores (YouTube, Spotify, Sketchfab) também viram imagem gerada; players (iframes) não carregam.
    await page.route(/^https:\/\/(i\.ytimg\.com|i\.scdn\.co|media\.sketchfab\.com)\//, async (route) => route.fulfill({ contentType: 'image/jpeg', body: await imagem(new URL(route.request().url()).hostname, 1280, 720) }));
    await page.route(/^https:\/\/(?!img\.popcrash|i\.ytimg|i\.scdn|media\.sketchfab)/, (route) => route.abort());
    await page.addInitScript(() => {
      window.__cls = 0;
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    });
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.evaluate(() => { for (const el of document.querySelectorAll('[loading="lazy"]')) el.setAttribute('loading', 'eager'); });
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 400) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } window.scrollTo(0, 0); });
    await page.waitForTimeout(300);
    const checks = await page.evaluate(() => {
      const imgs = [...document.querySelectorAll('.a2ui img')].filter((i) => !i.closest('dialog'));
      return {
        semRolagemLateral: document.documentElement.scrollWidth <= window.innerWidth + 1,
        imagensComAlt: imgs.every((i) => (i.getAttribute('alt') || '').trim().length > 0),
        imagensComDimensao: imgs.every((i) => i.getAttribute('width') && i.getAttribute('height')),
        cls: window.__cls,
      };
    });
    const r = { ssr, semRolagemLateral: checks.semRolagemLateral, imagensComAlt: checks.imagensComAlt, imagensComDimensao: checks.imagensComDimensao, cls: checks.cls <= CLS_MAX };
    if (blocos.includes('ComparacaoImagens')) r.slider = await page.locator('.a2ui-cmp-range').isVisible();
    if (blocos.includes('Camadas')) {
      // Troca de camada pelo rótulo (rádio + CSS): a 2ª figura fica visível.
      const box = page.locator('.a2ui-camadas').first();
      // Dentro de Abas, abre o painel "Versões" antes (composição navegação > mídia).
      if (!(await box.isVisible())) await page.locator('.a2ui-abas-rotulos label', { hasText: 'Versões' }).click();
      await box.locator('.a2ui-camadas-rotulos label').nth(1).click();
      await page.waitForTimeout(350);
      r.camadaTroca = (await box.locator('.a2ui-camada').nth(1).evaluate((e) => getComputedStyle(e).opacity)) === '1';
    }
    if (await page.locator('.a2ui-zoom').count()) {
      // Clica na primeira imagem de zoom que está por cima no ponto clicado (camada visível, fora do cabeçalho fixo).
      const alvo = await page.evaluate(() => {
        for (const a of document.querySelectorAll('.a2ui-zoom')) {
          a.scrollIntoView({ block: 'center' });
          const r = a.getBoundingClientRect();
          const x = r.left + 12, y = r.top + r.height / 2;
          if (r.width && a.contains(document.elementFromPoint(x, y))) return [x, y];
        }
        return null;
      });
      if (alvo) await page.mouse.click(alvo[0], alvo[1]);
      await page.waitForTimeout(100);
      r.zoomAbre = await page.locator('dialog.a2ui-zoom-dlg[open]').count() === 1;
      await page.keyboard.press('Escape');
      r.zoomFecha = await page.locator('dialog.a2ui-zoom-dlg[open]').count() === 0;
    }
    if (blocos.includes('Panorama')) {
      const v = await page.locator('.a2ui-panorama-vista').evaluate((e) => [e.scrollWidth, e.clientWidth, e.scrollLeft]);
      r.panoramaRola = v[0] > v[1] && v[2] > 0;
      if (!r.panoramaRola) console.log('panorama', v);
    }
    if (blocos.includes('Quadrinhos')) {
      const box = page.locator('.a2ui-camadas').first();
      await box.locator('.a2ui-camadas-rotulos label').nth(1).click();
      await page.waitForTimeout(350);
      r.paginaTroca = (await box.locator('.a2ui-camada').nth(1).evaluate((e) => getComputedStyle(e).opacity)) === '1';
    }
    await page.screenshot({ path: join(SHOTS, `${c.id}-${nome}.png`), fullPage: true });
    // Capítulo: minutagem da Cenas abre o player do Trailer naquele segundo (comunicação entre blocos).
    if (blocos.includes('Trailer') && blocos.includes('Cenas')) {
      const link = page.locator('.a2ui-cenas a.a2ui-cena-tempo').first();
      const seg = (await link.textContent()).split(':').map(Number).reduce((a, n) => a * 60 + n, 0);
      await link.click();
      r.capituloAbrePlayer = new RegExp(`start=${seg}\\b`).test(await page.locator('.a2ui-player iframe').getAttribute('src').catch(() => '') || '');
    }
    for (const sel of ['.a2ui-audio', '.a2ui-modelo3d']) {
      if (!(await page.locator(sel).count())) continue;
      await page.locator(`${sel} .a2ui-embed-btn`).click();
      r[`${sel.slice(6)}SobDemanda`] = (await page.locator(`${sel} iframe`).count()) === 1;
    }
    const blk = page.locator('.a2ui-anotada, .a2ui-camadas, .a2ui-storyboard, .a2ui-galeria, .a2ui-panorama, .a2ui-audio, .a2ui-cenas').first();
    if (await blk.count()) await blk.screenshot({ path: join(SHOTS, `${c.id}-${nome}-bloco.png`) });
    for (const [k, ok] of Object.entries(r)) { totals[k] ??= { ok: 0, total: 0 }; totals[k].total++; if (ok) totals[k].ok++; }
    const falhas = Object.entries(r).filter(([, ok]) => !ok).map(([k]) => k);
    console.log(`${falhas.length ? 'ERR' : 'OK '} ${c.id} ${nome}${falhas.length ? `: falhou ${falhas.join(', ')} (cls ${checks.cls.toFixed(3)})` : ''}`);
    report.push({ caso: c.id, viewport: nome, blocos, checks: r, cls: checks.cls });
    await ctx.close();
  }
}
await browser.close();
console.log(Object.entries(totals).map(([k, v]) => `${k} ${v.ok}/${v.total}`).join(' · '));
if (process.env.EVAL_OUT) await writeFile(process.env.EVAL_OUT, JSON.stringify({ totals, report }, null, 2));
process.exit(report.every((x) => Object.values(x.checks).every(Boolean)) ? 0 : 1);
