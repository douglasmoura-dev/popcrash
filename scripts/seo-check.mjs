// Validação ao vivo do checklist de clique (Douglas 20/12): título, meta, canonical www, NewsArticle, og:image,
// max-image-preview, links internos 200 e redirect da variante sem www em 1 salto. Só leitura (GET/HEAD no site).
// Uso: node scripts/seo-check.mjs [slug ...]   (sem slug: as 5 mais novas do /feed.xml)
import { pathToFileURL } from 'node:url';
import { META_MIN, META_MAX, TITULO_MAX, linksInternos, leadDireto } from './padrao-editorial.mjs';

const SITE = 'https://www.popcrash.com.br';
const UA = 'Mozilla/5.0 (compatible; PopCrashBot/1.0; +https://www.popcrash.com.br)';
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ent = (s = '') => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const attr = (html, re) => ent(html.match(re)?.[1] || '');

function lerCabecalho(html) {
  return {
    titulo: ent(html.match(/<title>([^<]*)<\/title>/)?.[1] || '').replace(/\s*[|–-]\s*PopCrash\s*$/i, ''),
    meta: attr(html, /<meta name="description" content="([^"]*)"/),
    canonical: attr(html, /<link rel="canonical" href="([^"]*)"/),
    ogImage: attr(html, /<meta property="og:image" content="([^"]*)"/),
    robots: attr(html, /<meta name="robots" content="([^"]*)"/),
  };
}

function falhasCabecalho(h, url) {
  const regras = [
    [!h.titulo || h.titulo.length > TITULO_MAX + 5, `título com ${h.titulo.length} caracteres`],
    [h.meta.length < META_MIN || h.meta.length > META_MAX, `meta com ${h.meta.length} caracteres`],
    [h.canonical !== url, `canonical ${h.canonical || 'ausente'}`],
    [!/^https:\/\//.test(h.ogImage), 'og:image ausente'],
    [!/max-image-preview:large/.test(h.robots), 'sem max-image-preview:large'],
  ];
  return regras.filter(([falhou]) => falhou).map(([, msg]) => msg);
}

function jsonLds(html) {
  return [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].flatMap((m) => {
    try { const j = JSON.parse(m[1]); return j['@graph'] || [j]; } catch { return []; }
  });
}

const temDouglas = (a) => a?.['@type'] === 'Person' && /Douglas Moura/.test(a?.name || '');
function falhasNewsArticle(art, url) {
  if (!art) return ['sem NewsArticle'];
  const out = ['headline', 'datePublished', 'dateModified', 'image', 'mainEntityOfPage'].filter((k) => !art[k]).map((k) => `NewsArticle sem ${k}`);
  const me = art.mainEntityOfPage;
  if (me && me !== url && me?.['@id'] !== url) out.push('mainEntityOfPage fora do canonical');
  if (![].concat(art.author || []).some(temDouglas)) out.push('author sem Person Douglas Moura');
  if (!/Organization$/.test(art.publisher?.['@type'] || '') || !art.publisher?.logo) out.push('publisher sem Organization/logo');
  return out;
}

// Confere o HTML de uma matéria. Devolve { falhas: [], info: {} }. Pura (testável sem rede).
export function checarHtml(html, slug) {
  const url = `${SITE}/posts/${slug}`;
  const h = lerCabecalho(html);
  const falhas = [...falhasCabecalho(h, url), ...falhasNewsArticle(jsonLds(html).find((n) => n['@type'] === 'NewsArticle'), url)];
  const corpo = html.match(/<article[\s\S]*<\/article>/)?.[0] || html;
  if (!leadDireto(corpo)) falhas.push('lead não é resposta direta');
  const links = linksInternos(corpo).filter((s) => s !== slug && SLUG.test(s));
  return { falhas, info: { titulo: h.titulo, meta: h.meta.length, links } };
}

async function status(url, method = 'HEAD') {
  const r = await fetch(url, { method, redirect: 'manual', headers: { 'user-agent': UA } });
  return { code: r.status, location: r.headers.get('location') || '' };
}

export async function checarMateria(slug) {
  if (!SLUG.test(slug)) return { slug, falhas: ['slug inválido'] };
  const r = await fetch(`${SITE}/posts/${slug}`, { headers: { 'user-agent': UA } });
  if (r.status !== 200) return { slug, falhas: [`HTTP ${r.status}`] };
  const { falhas, info } = checarHtml(await r.text(), slug);
  const links = [...new Set(info.links)].slice(0, 6);
  if (links.length < 1) falhas.push('sem link interno');
  for (const s of links) {
    const st = await status(`${SITE}/posts/${s}`);
    if (st.code !== 200) falhas.push(`link /posts/${s} HTTP ${st.code}`);
  }
  const apex = await status(`https://popcrash.com.br/posts/${slug}`);
  if (![301, 308].includes(apex.code) || apex.location !== `${SITE}/posts/${slug}`) falhas.push(`sem www: ${apex.code} -> ${apex.location || '-'}`);
  return { slug, falhas, ...info, links };
}

async function recentes(n = 5) {
  const xml = await (await fetch(`${SITE}/feed.xml`, { headers: { 'user-agent': UA } })).text();
  return [...xml.matchAll(/<link>https:\/\/www\.popcrash\.com\.br\/posts\/([a-z0-9-]+)<\/link>/g)].map((m) => m[1]).slice(0, n);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const slugs = process.argv.slice(2).length ? process.argv.slice(2) : await recentes(5);
  let ruins = 0;
  for (const s of slugs) {
    const r = await checarMateria(s).catch((e) => ({ slug: s, falhas: [e.message] }));
    if (r.falhas.length) ruins++;
    console.log(`${r.falhas.length ? 'FALHA' : 'OK   '} ${s} | título ${r.titulo?.length ?? '?'} | meta ${r.meta ?? '?'} | links ${r.links?.length ?? 0}${r.falhas.length ? ` | ${r.falhas.join('; ')}` : ''}`);
  }
  process.exitCode = ruins ? 1 : 0;
}
