// Eval "Visual First" das páginas no navegador (Playwright + Chrome), contra o site no ar.
// Home (desktop e celular): sem rolagem lateral, toda imagem com alt, LCP, capas distintas, sem arte genérica,
// pelo menos 3 categorias nas primeiras matérias. Matérias (as N primeiras da home, desktop e celular): capa visível
// sem rolar, capa com 1200px, alt, og:image que abre e é imagem, peso da página, LCP, sem rolagem lateral,
// trailer carregado quando há bloco de trailer, CLS ≤ 0,1. Sem JavaScript: h1, texto, canonical, indexável,
// JSON-LD NewsArticle com paridade (headline = h1, imagem = og:image), blocos A2UI no HTML do servidor. Regressão visual: compara o screenshot com a base (EVAL_BASELINE).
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

// Home
let links = [];
for (const [vpName, vp] of Object.entries(VIEWPORTS)) {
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
if (['pagina_abre', 'capa_visivel_sem_rolar', 'og_image', 'sem_js_texto', 'jsonld_newsarticle', 'sem_js_indexavel'].some((k) => totals[k] && totals[k].ok < totals[k].total)) process.exitCode = 1;
