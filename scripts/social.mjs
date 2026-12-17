// Posts de redes sociais citados na fonte (Douglas, 17/12: "link do X também é válido", "link de outros lugares devem
// ser mostrados"). X, Bluesky, TikTok, Reddit e Threads, como o Instagram (embeds.mjs): o link tem que estar no HTML da
// notícia original, o provedor confirma que o post existe (oEmbed ou página de embed oficial) e o site mostra o embed
// oficial. A IA nunca escolhe post. O texto do post (com crédito) vem do provedor, não da IA.

const UA = 'Mozilla/5.0 (compatible; PopCrashBot/1.0; +https://popcrash.com.br)';
const MAX_POSTS = 3;

/** Formato do campo midia de cada provedor (também validado em a2ui.mjs e usado pelo site para montar o embed). */
export const SOCIAL_MIDIA = {
  x: /^\d{5,25}$/,
  bluesky: /^did:plc:[a-z2-7]{24}\/[a-z2-7]{13}$/,
  tiktok: /^\d{8,25}$/,
  reddit: /^[A-Za-z0-9_]{2,21}\/[a-z0-9]{4,10}$/,
  threads: /^[A-Za-z0-9_.]{1,30}\/[A-Za-z0-9_-]{5,20}$/,
};

/** Endereço do embed oficial de cada provedor (iframe). */
export function socialEmbedUrl(provedor, midia) {
  if (!SOCIAL_MIDIA[provedor]?.test(String(midia || ''))) return '';
  const [a, b] = String(midia).split('/');
  return {
    x: () => `https://platform.twitter.com/embed/Tweet.html?id=${a}&dnt=true&theme=dark`,
    bluesky: () => `https://embed.bsky.app/embed/${a}/app.bsky.feed.post/${b}`,
    tiktok: () => `https://www.tiktok.com/embed/v2/${a}`,
    reddit: () => `https://embed.reddit.com/r/${a}/comments/${b}/?embed=true&theme=dark`,
    threads: () => `https://www.threads.net/@${a}/post/${b}/embed`,
  }[provedor]();
}

/** Link público do post (botão "Ver no ..."). */
export function socialLink(provedor, midia, autor = '') {
  if (!SOCIAL_MIDIA[provedor]?.test(String(midia || ''))) return '';
  const [a, b] = String(midia).split('/');
  return {
    x: () => `https://x.com/${autor || 'i'}/status/${a}`,
    bluesky: () => `https://bsky.app/profile/${a}/post/${b}`,
    tiktok: () => `https://www.tiktok.com/${autor ? `@${autor}` : '@'}/video/${a}`,
    reddit: () => `https://www.reddit.com/r/${a}/comments/${b}/`,
    threads: () => `https://www.threads.net/@${a}/post/${b}`,
  }[provedor]();
}

// Links de post (não de perfil) no HTML. Bluesky guarda o handle; o DID vem do oEmbed.
const PADROES = [
  ['x', /(?:twitter|x)\.com\/(?:#!\/)?([A-Za-z0-9_]{1,15})\/status(?:es)?\/(\d{5,25})/g, (m) => ({ id: m[2], autor: m[1] === 'i' ? '' : m[1] })],
  ['bluesky', /bsky\.app\/profile\/([A-Za-z0-9.:_-]{3,253})\/post\/([a-z2-7]{13})/g, (m) => ({ id: `${m[1]}/${m[2]}`, autor: m[1] })],
  ['tiktok', /tiktok\.com\/@([A-Za-z0-9_.]{2,24})\/video\/(\d{8,25})/g, (m) => ({ id: m[2], autor: m[1] })],
  ['reddit', /reddit\.com\/r\/([A-Za-z0-9_]{2,21})\/comments\/([a-z0-9]{4,10})/g, (m) => ({ id: `${m[1]}/${m[2]}`, autor: '' })],
  ['threads', /threads\.(?:net|com)\/@([A-Za-z0-9_.]{1,30})\/post\/([A-Za-z0-9_-]{5,20})/g, (m) => ({ id: `${m[1]}/${m[2]}`, autor: m[1] })],
];

/** Posts de redes sociais no HTML da fonte: [{ provedor, id, autor }], sem repetir, na ordem em que aparecem. */
export function socialIds(html = '') {
  const t = String(html).replace(/\\\//g, '/');
  const achados = [];
  for (const [provedor, re, pega] of PADROES) {
    for (const m of t.matchAll(re)) achados.push({ provedor, pos: m.index, ...pega(m) });
  }
  const vistos = new Set();
  return achados.sort((a, b) => a.pos - b.pos)
    .filter((p) => !vistos.has(`${p.provedor}:${p.id}`) && vistos.add(`${p.provedor}:${p.id}`))
    .map(({ pos, ...p }) => p);
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
const texto = (s = '') => String(s).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e) => {
    const n = e[0] === '#' ? (e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : NaN;
    return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ENT[e.toLowerCase()] ?? all;
  }).replace(/\s+/g, ' ').trim();
const corta = (s, max) => (s.length <= max ? s : `${s.slice(0, max).replace(/\s+\S*$/, '')}…`);
const handle = (s = '') => (/^[A-Za-z0-9_.]{1,30}$/.test(s) ? s : '');

async function pede(url, fetchFn, json = true) {
  try {
    const res = await fetchFn(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    return json ? await res.json() : await res.text();
  } catch {
    return null;
  }
}
const oembed = (base, link, fetchFn) => pede(`${base}?url=${encodeURIComponent(link)}`, fetchFn);

// Cada provedor confirma o post e devolve { midia, autor, nome, texto } ou null (removido, privado, rede fora).
const CONFIRMA = {
  async x({ id, autor }, fetchFn) {
    const o = await oembed('https://publish.twitter.com/oembed', `https://twitter.com/${autor || 'i'}/status/${id}`, fetchFn);
    if (!o?.html) return null;
    const quem = handle(String(o.author_url || '').split('/').pop()) || handle(autor);
    return { midia: id, autor: quem, nome: o.author_name, texto: texto(o.html.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1]) };
  },
  async bluesky({ id }, fetchFn) {
    const o = await oembed('https://embed.bsky.app/oembed', `https://bsky.app/profile/${id.replace('/', '/post/')}`, fetchFn);
    const uri = String(o?.html || '').match(/at:\/\/(did:plc:[a-z2-7]{24})\/app\.bsky\.feed\.post\/([a-z2-7]{13})/);
    if (!uri) return null;
    return { midia: `${uri[1]}/${uri[2]}`, autor: handle(id.split('/')[0]), nome: o.author_name, texto: texto(o.html.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1]) };
  },
  async tiktok({ id, autor }, fetchFn) {
    const o = await oembed('https://www.tiktok.com/oembed', `https://www.tiktok.com/@${autor}/video/${id}`, fetchFn);
    return o?.html || o?.title !== undefined ? { midia: id, autor: handle(o.author_unique_id || autor), nome: o.author_name, texto: texto(o.title) } : null;
  },
  async reddit({ id }, fetchFn) {
    const [sub, post] = id.split('/');
    const o = await oembed('https://www.reddit.com/oembed', `https://www.reddit.com/r/${sub}/comments/${post}/`, fetchFn);
    return o?.html ? { midia: id, autor: handle(o.author_name), nome: `r/${sub}`, texto: texto(o.title) } : null;
  },
  // Threads não tem oEmbed sem chave: vale a página de embed oficial respondendo com o post.
  async threads({ id }, fetchFn) {
    const [user, code] = id.split('/');
    const html = await pede(`https://www.threads.net/@${user}/post/${code}/embed`, fetchFn, false);
    return html && html.includes(code) ? { midia: id, autor: user, nome: '', texto: '' } : null;
  },
};

async function confirma(p, fetchFn) {
  const r = await CONFIRMA[p.provedor](p, fetchFn).catch(() => null);
  if (!r || !SOCIAL_MIDIA[p.provedor].test(r.midia)) {
    console.log(`[social] ${p.provedor} ${p.id} sem confirmação: fica de fora`);
    return null;
  }
  const nome = corta(texto(r.nome || ''), 80);
  const t = corta(r.texto || '', 280);
  return { component: 'Social', provedor: p.provedor, midia: r.midia, ...(r.autor ? { autor: r.autor } : {}), ...(nome ? { nome } : {}), ...(t ? { texto: t } : {}) };
}

/** Blocos Social confirmados para os posts da fonte que a superfície ainda não tem (até MAX_POSTS). */
export async function socialBlocos(html, blocks, fetchFn = fetch) {
  const jaTem = new Set(blocks.filter((b) => b.component === 'Social').map((b) => `${b.provedor}:${b.midia}`));
  const out = [];
  for (const p of socialIds(html)) {
    if (out.length + jaTem.size >= MAX_POSTS) break;
    const b = await confirma(p, fetchFn);
    if (b && !jaTem.has(`${b.provedor}:${b.midia}`)) {
      jaTem.add(`${b.provedor}:${b.midia}`);
      out.push(b);
    }
  }
  return out;
}
