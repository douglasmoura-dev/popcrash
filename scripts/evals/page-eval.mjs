// Eval "Visual First" das páginas no navegador (Playwright + Chrome), contra o site no ar.
// Home (desktop e celular): sem rolagem lateral, toda imagem com alt, LCP, capas distintas, sem arte genérica,
// pelo menos 3 categorias nas primeiras matérias. Matérias (as N primeiras da home, desktop e celular): capa visível
// sem rolar, capa com 1200px, alt, og:image que abre e é imagem, peso da página, LCP, sem rolagem lateral,
// trailer carregado quando há bloco de trailer, CLS ≤ 0,1. Sem JavaScript: h1, texto, canonical, indexável,
// JSON-LD NewsArticle com paridade (headline = h1, imagem = og:image), blocos A2UI no HTML do servidor. Regressão visual: compara o screenshot com a base (EVAL_BASELINE).
// Vitrine A2UI (#196-#200): EVAL_VITRINE=ids separados por vírgula ou prefixo terminado em * (ex.: layout-*) abre
// /a2ui/vitrine/<id> (site local com A2UI_VITRINE=1) em desktop e celular, com screenshot e checagens de composição:
// sem rolagem lateral, alt, CLS, blocos no HTML sem JS, Secao lado a lado no desktop e empilhada no celular.
//   npm i -D playwright (ou global) e Chrome instalado.
//   node scripts/evals/page-eval.mjs   (EVAL_SITE padrão https://www.popcrash.com.br; EVAL_N padrão 5;
//        EVAL_SHOTS pasta dos screenshots; EVAL_BASELINE pasta base, criada no 1º uso; EVAL_OUT=arquivo.json)
import { mkdir, writeFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { homeDiversity } from './visual.mjs';

const SITE = (process.env.EVAL_SITE || 'https://www.popcrash.com.br').replace(/\/+$/, '');
const N = Math.min(Math.max(Number(process.env.EVAL_N) || 5, 1), 20);
const SHOTS = process.env.EVAL_SHOTS || 'eval-shots';
const BASELINE = process.env.EVAL_BASELINE || '';
const LCP_MAX = Number(process.env.EVAL_LCP_MS || 2500);
const CLS_MAX = Number(process.env.EVAL_CLS || 0.1);
const WEIGHT_MAX = Number(process.env.EVAL_WEIGHT_KB || 3000) * 1024;
const DIFF_MAX = Number(process.env.EVAL_DIFF_MAX || 0.15);

const VITRINE = (process.env.EVAL_VITRINE || '').split(',').map((s) => s.trim()).filter(Boolean);

let chromium;
try { ({ chromium } = await import('playwright')); } catch { throw new Error('instale o playwright: npm i -D playwright'); }
const browser = await chromium.launch({ channel: process.env.EVAL_CHROME_CHANNEL || 'chrome' }).catch(() => chromium.launch());
const VIEWPORTS = { desktop: { width: 1366, height: 860 }, celular: { width: 390, height: 844, isMobile: true, hasTouch: true } };
await mkdir(SHOTS, { recursive: true });

const totals = {};
const report = [];
const record = (page, checks) => {
  for (const [k, ok] of Object.entries(checks)) {
    totals[k] ??= { ok: 0, total: 0 };
    totals[k].total++;
    if (ok) totals[k].ok++;
  }
  const fails = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
  report.push({ page, checks });
  console.log(`${fails.length ? 'ERR' : 'OK '} ${page}${fails.length ? `: falhou ${fails.join(', ')}` : ''}`);
};

// Diferença média por pixel (0 a 1) entre o screenshot e a base, na mesma largura. Sem base, grava a atual.
async function regression(name, shot) {
  if (!BASELINE) return null;
  const base = join(BASELINE, `${name}.png`);
  if (!(await access(base).then(() => true, () => false))) {
    await mkdir(BASELINE, { recursive: true });
    await writeFile(base, shot);
    return null;
  }
  const meta = await sharp(base).metadata();
  const w = meta.width, h = Math.min(meta.height, 3000);
  const raw = (img) => sharp(img).resize(w, h, { fit: 'cover', position: 'top' }).removeAlpha().raw().toBuffer();
  const [a, b] = await Promise.all([raw(base), raw(shot)]);
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / (a.length * 255);
}

async function open(url, vp) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, hasTouch: vp.hasTouch, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  let bytes = 0;
  page.on('response', async (r) => { bytes += Number(r.headers()['content-length'] || 0); });
  await page.addInitScript(() => {
    window.__lcp = 0;
    window.__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
  });
  const res = await page.goto(url, { waitUntil: 'load', timeout: 45000 });
  await page.waitForTimeout(1500);
  const info = await page.evaluate(() => ({
    lcp: window.__lcp,
    cls: window.__cls,
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    imgsSemAlt: [...document.images].filter((i) => !(i.getAttribute('alt') || '').trim() && i.getAttribute('aria-hidden') !== 'true').length,
    og: document.querySelector('meta[property="og:image"]')?.getAttribute('content') || '',
  }));
  return { ctx, page, res, bytes: () => bytes, info };
}

// Vitrine A2UI: fixtures do eval de blocos renderizadas como matéria (o motor escolhe e compõe; sem IA na visita).
if (VITRINE.length) {
  const { vitrineIds, VITRINE_IMAGEM } = await import('./a2ui-vitrine.mjs');
  const ids = [...new Set(VITRINE.flatMap((v) => (v.endsWith('*') ? vitrineIds(v.slice(0, -1)) : [v])))];
  // Arte local no lugar da imagem de slot (o eval não depende de rede nem de imagem real).
  const arte = await sharp({ create: { width: 1600, height: 900, channels: 3, background: '#2a1408' } })
    .composite([{ input: Buffer.from('<svg width="1600" height="900"><defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#ff6a00"/><stop offset="1" stop-color="#3b0a45"/></linearGradient></defs><rect width="1600" height="900" fill="url(#g)"/><circle cx="1150" cy="300" r="220" fill="#ffd166" opacity=".55"/><text x="80" y="140" font-size="64" font-family="sans-serif" fill="#fff" opacity=".8">fixture</text></svg>'), top: 0, left: 0 }])
    .jpeg({ quality: 80 }).toBuffer();
  for (const id of ids) {
    for (const [vpName, vp] of Object.entries(VIEWPORTS)) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, hasTouch: vp.hasTouch, deviceScaleFactor: 1 });
      await ctx.route(VITRINE_IMAGEM.url, (r) => r.fulfill({ status: 200, contentType: 'image/jpeg', body: arte }));
      await ctx.addInitScript(() => {
        window.__cls = 0;
        new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
      });
      const page = await ctx.newPage();
      const res = await page.goto(`${SITE}/a2ui/vitrine/${id}`, { waitUntil: 'load', timeout: 45000 }).catch(() => null);
      await page.waitForTimeout(800);
      const info = await page.evaluate(() => ({
        cls: window.__cls,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        imgsSemAlt: [...document.images].filter((i) => !(i.getAttribute('alt') || '').trim() && i.getAttribute('aria-hidden') !== 'true').length,
        // Por Secao: quantos filhos dividem a mesma linha (mesmo topo) e se algum filho vaza do container.
        secoes: [...document.querySelectorAll('.a2ui-secao')].filter((s) => s.getBoundingClientRect().width > 0).map((s) => {
          const itens = [...s.querySelectorAll(':scope > .a2ui-secao-filhos > .a2ui-secao-item, :scope > .a2ui-secao-palco > .a2ui-secao-filhos > .a2ui-secao-item')].map((i) => i.getBoundingClientRect());
          const box = s.getBoundingClientRect();
          return { layout: [...s.classList].find((c) => /^a2ui-secao-(grid|stack|row|split|bento|overlay)$/.test(c))?.slice(11) || '', lado: itens.length > 1 && Math.abs(itens[0].top - itens[1].top) < 2, vaza: itens.some((r) => r.right > box.right + 1 || r.left < box.left - 1) };
        }),
      }));
      const shot = await page.screenshot({ fullPage: true });
      await writeFile(join(SHOTS, `vitrine-${id}-${vpName}.png`), shot);
      // Secao dentro de Abas (#196/#197): abre pelo teclado a aba que tem a composição e mede de novo.
      const aba = await page.evaluate(() => {
        const p = [...document.querySelectorAll('.a2ui-aba-painel')].find((x) => x.querySelector('.a2ui-secao'));
        return p ? p.id.replace(/-p(\d+)$/, '-$1') : '';
      });
      let abaOk;
      if (aba) {
        await page.focus(`#${aba}`).catch(() => {});
        await page.keyboard.press('Space');
        await page.waitForTimeout(200);
        const s = await page.evaluate(() => {
          const sec = [...document.querySelectorAll('.a2ui-aba-painel .a2ui-secao')].find((x) => x.getBoundingClientRect().width > 0);
          const it = sec ? [...sec.querySelectorAll('.a2ui-secao-item')].map((i) => i.getBoundingClientRect().top) : [];
          return { visivel: Boolean(sec), lado: it.length > 1 && Math.abs(it[0] - it[1]) < 2 };
        });
        abaOk = s.visivel && (vpName === 'celular' ? !s.lado : s.lado);
        await writeFile(join(SHOTS, `vitrine-${id}-${vpName}-aba.png`), await page.screenshot({ fullPage: true }));
      }
      const lado = info.secoes.filter((x) => x.layout !== 'stack');
      record(`vitrine ${id} (${vpName})`, {
        pagina_abre: Boolean(res?.ok()),
        sem_rolagem_lateral: !info.overflow,
        imagens_com_alt: info.imgsSemAlt === 0,
        cls_ok: info.cls <= CLS_MAX,
        ...(abaOk === undefined ? {} : { secao_na_aba_pelo_teclado: abaOk }),
        ...(info.secoes.length ? { secao_sem_vazar: info.secoes.every((x) => !x.vaza) } : {}),
        ...(lado.length ? { [vpName === 'celular' ? 'secao_empilha_no_celular' : 'secao_lado_a_lado_no_desktop']: vpName === 'celular' ? lado.every((x) => !x.lado) : lado.every((x) => x.lado) } : {}),
      });
      await ctx.close();
    }
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const page = await ctx.newPage();
    const res = await page.goto(`${SITE}/a2ui/vitrine/${id}`, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => null);
    const ssr = await page.evaluate(() => ({
      blocos: document.querySelectorAll('.a2ui-block').length,
      vazios: [...document.querySelectorAll('.a2ui-block')].filter((b) => !(b.textContent || '').trim()).length,
      paragrafos: document.querySelectorAll('.prose p').length,
      robots: document.querySelector('meta[name="robots"]')?.getAttribute('content') || '',
    }));
    record(`vitrine ${id} (sem JS)`, { sem_js_abre: Boolean(res?.ok()), a2ui_ssr: ssr.blocos > 0 && ssr.vazios === 0, sem_js_texto: ssr.paragrafos >= 2, vitrine_noindex: /noindex/i.test(ssr.robots) });
    await ctx.close();
  }
}

// Home
let links = [];
if (!VITRINE.length) for (const [vpName, vp] of Object.entries(VIEWPORTS)) {
  const { ctx, page, info } = await open(`${SITE}/`, vp);
  const cards = await page.$$eval('a[href^="/posts/"]', (as) => as.slice(0, 12).map((a) => ({
    href: a.getAttribute('href'),
    cover_url: a.querySelector('img')?.getAttribute('src') || '',
    niche: a.querySelector('.tag')?.textContent?.trim() || '',
  })));
  if (!links.length) links = [...new Set(cards.map((c) => c.href))].slice(0, N);
  const shot = await page.screenshot({ fullPage: true });
  await writeFile(join(SHOTS, `home-${vpName}.png`), shot);
  const diff = await regression(`home-${vpName}`, shot);
  const unique = [...new Map(cards.map((c) => [c.href, c])).values()];
  record(`home (${vpName})`, {
    sem_rolagem_lateral: !info.overflow,
    imagens_com_alt: info.imgsSemAlt === 0,
    lcp_ok: info.lcp > 0 && info.lcp <= LCP_MAX,
    cls_ok: info.cls <= CLS_MAX,
    ...homeDiversity(unique),
    ...(diff == null ? {} : { regressao_visual: diff <= DIFF_MAX }),
  });
  await ctx.close();
}

// Matérias
for (const href of links) {
  for (const [vpName, vp] of Object.entries(VIEWPORTS)) {
    const { ctx, page, res, bytes, info } = await open(`${SITE}${href}`, vp);
    const cover = await page.$('.article-cover img');
    const box = cover ? await cover.boundingBox() : null;
    const natural = cover ? await cover.evaluate((i) => ({ w: i.naturalWidth, alt: i.alt })) : { w: 0, alt: '' };
    let ogOk = false;
    if (/^https:\/\//.test(info.og)) {
      const og = await page.request.get(info.og, { timeout: 20000 }).catch(() => null);
      ogOk = Boolean(og?.ok() && (og.headers()['content-type'] || '').startsWith('image/'));
    }
    const trailerBlock = await page.$('iframe[src*="youtube"], [data-a2ui="Trailer"], .a2ui-trailer');
    const slug = href.split('/').pop();
    const shot = await page.screenshot({ fullPage: true });
    await writeFile(join(SHOTS, `${slug}-${vpName}.png`), shot);
    const diff = await regression(`${slug}-${vpName}`, shot);
    record(`${href} (${vpName})`, {
      pagina_abre: Boolean(res?.ok()),
      capa_visivel_sem_rolar: Boolean(box && box.y < vp.height && box.height > 50),
      capa_1200px: natural.w >= 1200,
      capa_alt: Boolean(natural.alt.trim()),
      og_image: ogOk,
      imagens_com_alt: info.imgsSemAlt === 0,
      sem_rolagem_lateral: !info.overflow,
      lcp_ok: info.lcp > 0 && info.lcp <= LCP_MAX,
      cls_ok: info.cls <= CLS_MAX,
      peso_ok: bytes() <= WEIGHT_MAX,
      ...(trailerBlock ? { trailer_carrega: await trailerBlock.isVisible() } : {}),
      ...(diff == null ? {} : { regressao_visual: diff <= DIFF_MAX }),
    });
    await ctx.close();
  }
}
// Sem JavaScript (como um robô de busca simples): o conteúdo e o SEO precisam estar no HTML do servidor.
for (const href of links) {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  const res = await page.goto(`${SITE}${href}`, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => null);
  const seo = await page.evaluate(() => {
    const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap((s) => {
      try { const d = JSON.parse(s.textContent || '{}'); return d['@graph'] || [d]; } catch { return []; }
    });
    const article = ld.find((d) => d['@type'] === 'NewsArticle') || {};
    const h1 = document.querySelector('h1')?.textContent?.trim() || '';
    return {
      h1,
      paragrafos: document.querySelectorAll('.prose p').length,
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
      robots: document.querySelector('meta[name="robots"]')?.getAttribute('content') || '',
      headline: article.headline || '',
      ldImage: Array.isArray(article.image) ? article.image[0] : article.image || '',
      og: document.querySelector('meta[property="og:image"]')?.getAttribute('content') || '',
      blocosA2ui: document.querySelectorAll('.a2ui-block').length,
      a2uiSemTexto: [...document.querySelectorAll('.a2ui-block')].filter((b) => !(b.textContent || '').trim()).length,
      textoAntesDosBlocos: (document.querySelector('.prose')?.textContent || '').trim().length,
    };
  });
  record(`${href} (sem JS)`, {
    sem_js_abre: Boolean(res?.ok()),
    sem_js_h1: Boolean(seo.h1),
    sem_js_texto: seo.paragrafos >= 2,
    sem_js_canonical: seo.canonical.includes(href),
    sem_js_indexavel: !/noindex/i.test(seo.robots),
    jsonld_newsarticle: Boolean(seo.headline),
    jsonld_paridade: Boolean(seo.headline) && seo.h1.startsWith(seo.headline.replace(/…$/, '')),
    jsonld_imagem_og: !seo.og || seo.ldImage === seo.og,
    ...(seo.blocosA2ui ? { a2ui_ssr: seo.a2uiSemTexto === 0, texto_editorial_mantido: seo.textoAntesDosBlocos > 200 } : {}),
  });
  await ctx.close();
}
await browser.close();

console.log(`\nPáginas: ${report.length} (${SITE})`);
for (const [k, { ok, total }] of Object.entries(totals)) console.log(`  ${k.padEnd(24)} ${ok}/${total} (${Math.round(ok / total * 100)}%)`);
if (process.env.EVAL_OUT) await writeFile(process.env.EVAL_OUT, JSON.stringify({ site: SITE, totals, report }, null, 1));
if (['pagina_abre', 'capa_visivel_sem_rolar', 'secao_sem_vazar', 'secao_na_aba_pelo_teclado', 'a2ui_ssr', 'secao_empilha_no_celular', 'secao_lado_a_lado_no_desktop', 'og_image', 'sem_js_texto', 'jsonld_newsarticle', 'sem_js_indexavel'].some((k) => totals[k] && totals[k].ok < totals[k].total)) process.exitCode = 1;
