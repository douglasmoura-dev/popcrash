// Gera posts a partir de feeds RSS:
//   feed -> texto pt-BR (API da NVIDIA) -> capa (Wikimedia Commons, com crédito;
//   fallback: imagem gerada no Google) -> INSERT em posts.
// Uso: npm run news   (DRY_RUN=1 não grava nada)
import postgres from 'postgres';
import slugify from 'slugify';

const env = process.env;
const DRY = env.DRY_RUN === '1';
const MAX_POSTS = Number(env.NEWS_MAX_POSTS || 5);
const NVIDIA_URL = env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1';
const NVIDIA_MODEL = env.NVIDIA_MODEL || 'mistralai/mistral-large-4-1t-a52b';
const COMMONS_API = env.COMMONS_API_URL || 'https://commons.wikimedia.org/w/api.php';
const GOOGLE_URL = env.GOOGLE_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta';
const GOOGLE_IMAGE_MODEL = env.GOOGLE_IMAGE_MODEL || 'gemini-2.5-flash-image';
// A Wikimedia exige User-Agent identificável: https://meta.wikimedia.org/wiki/User-Agent_policy
const USER_AGENT = env.NEWS_USER_AGENT || 'PopCrashBot/1.0 (news cover fetcher)';

// NEWS_FEEDS='{"games":["https://..."],"tech_ai":[...]}' sobrescreve os padrões.
const FEEDS = env.NEWS_FEEDS ? JSON.parse(env.NEWS_FEEDS) : {
  games: ['https://www.gamespot.com/feeds/news/', 'https://www.polygon.com/rss/index.xml'],
  cultura_pop: ['https://variety.com/feed/'],
  tech_ai: ['https://techcrunch.com/feed/', 'https://www.theverge.com/rss/index.xml'],
};

const need = (k) => { if (!env[k]) throw new Error(`faltando env ${k}`); return env[k]; };
const sql = postgres(need('DATABASE_URL'), { max: 2 });

async function http(url, opts = {}, ms = 60_000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`${res.status} ${new URL(url).host}: ${(await res.text()).slice(0, 200)}`);
  return res;
}

// ---------- RSS/Atom ----------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const text = (s = '') => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&(\w+);/g, (m, n) => ENT[n] ?? m)
  .replace(/\s+/g, ' ').trim();
const tag = (xml, name) => xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'))?.[1];

export function parseFeed(xml) {
  return [...xml.matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi)].map(([raw]) => {
    const link = text(tag(raw, 'link')) || raw.match(/<link[^>]*href="([^"]+)"/i)?.[1] || '';
    return {
      id: text(tag(raw, 'guid') || tag(raw, 'id')) || link,
      link,
      title: text(tag(raw, 'title')),
      summary: text(tag(raw, 'content:encoded') || tag(raw, 'description') || tag(raw, 'summary') || tag(raw, 'content')).slice(0, 4000),
    };
  }).filter((i) => i.id && i.title);
}

// ---------- Texto (NVIDIA) ----------
const ALLOWED = new Set(['p', 'h2', 'h3', 'ul', 'ol', 'li', 'strong', 'em', 'blockquote']);
// content vai para dangerouslySetInnerHTML: só tags da lista, sem atributos.
export const sanitize = (html) => String(html)
  .replace(/<(script|style|iframe)[\s\S]*?<\/\1>/gi, '')
  .replace(/<\/?([a-z][a-z0-9]*)\b[^>]*>/gi, (m, t) =>
    ALLOWED.has(t.toLowerCase()) ? (m[1] === '/' ? `</${t.toLowerCase()}>` : `<${t.toLowerCase()}>`) : '');

async function writePost(item, niche) {
  const res = await http(`${NVIDIA_URL}/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${need('NVIDIA_API_KEY')}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: NVIDIA_MODEL,
      temperature: 0.4,
      max_tokens: 2000,
      messages: [
        { role: 'system', content:
          'Você é redator do PopCrash (games, cultura pop, tech). Escreva em português do Brasil uma notícia ORIGINAL ' +
          'baseada apenas nos fatos do material fornecido: não invente fatos, números ou citações, e não copie frases. ' +
          'Responda SOMENTE com um JSON: {"title": string, "excerpt": string (até 200 caracteres), ' +
          '"content": string (HTML com <p>, <h2>, <ul>, <li>, <strong>; 3 a 6 parágrafos), ' +
          '"tags": string[] (3 a 5), "meta_description": string (até 155 caracteres), ' +
          '"image_query": string (nome do principal assunto — jogo, pessoa, empresa, obra — para buscar foto no Wikimedia Commons)}' },
        { role: 'user', content: `Nicho: ${niche}\nTítulo original: ${item.title}\nResumo: ${item.summary}\nFonte: ${item.link}` },
      ],
    }),
  }, 120_000);
  const out = (await res.json()).choices?.[0]?.message?.content ?? '';
  const post = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
  if (!post.title || !post.content) throw new Error('LLM devolveu JSON sem title/content');
  return {
    title: text(post.title),
    excerpt: text(post.excerpt).slice(0, 300) || null,
    content: sanitize(post.content),
    tags: (Array.isArray(post.tags) ? post.tags : []).map((t) => text(String(t))).filter(Boolean).slice(0, 5),
    meta_description: text(post.meta_description).slice(0, 160) || null,
    image_query: text(post.image_query) || text(post.title),
  };
}

// ---------- Capa: Wikimedia Commons ----------
const FREE = /^(cc0|cc[ -]by(-sa)?\b|public domain|pd\b)/i; // exclui NC/ND
export async function commonsCover(query) {
  const u = new URL(COMMONS_API);
  u.search = new URLSearchParams({
    action: 'query', format: 'json', generator: 'search', gsrnamespace: '6', gsrlimit: '10',
    gsrsearch: `${query} filetype:bitmap`, prop: 'imageinfo',
    iiprop: 'url|extmetadata|mime|size', iiurlwidth: '1200',
  });
  const data = await (await http(u, { headers: { 'user-agent': USER_AGENT } }, 20_000)).json();
  const pages = Object.values(data.query?.pages ?? {}).sort((a, b) => a.index - b.index);
  for (const p of pages) {
    const ii = p.imageinfo?.[0];
    const meta = ii?.extmetadata ?? {};
    const license = meta.LicenseShortName?.value ?? '';
    if (!ii || !/^image\/(jpeg|png|webp)$/.test(ii.mime) || ii.width < 800 || ii.width < ii.height) continue;
    if (!FREE.test(license) || /-n[cd]\b/i.test(license)) continue;
    const author = text(meta.Artist?.value) || text(meta.Credit?.value) || 'Autor desconhecido';
    return {
      cover_url: ii.thumburl || ii.url,
      cover_credit: `${author.slice(0, 120)} / Wikimedia Commons`,
      cover_license: license,
      cover_source_url: ii.descriptionurl,
    };
  }
  return null;
}

// ---------- Capa: fallback gerado no Google ----------
async function generatedCover(post) {
  const res = await http(`${GOOGLE_URL}/models/${GOOGLE_IMAGE_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': need('GOOGLE_API_KEY'), 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text:
        `Ilustração editorial 16:9 para capa de notícia sobre: "${post.title}". ` +
        'Estilo digital moderno, cores vibrantes. Sem texto, sem logotipos, sem rostos de pessoas reais.' }] }],
      generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
    }),
  }, 120_000);
  const part = (await res.json()).candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
  if (!part) throw new Error('Google não devolveu imagem');
  let cover_url = '(dry-run)';
  if (!DRY) {
    const [{ id }] = await sql`
      INSERT INTO covers (mime, data) VALUES (${part.mimeType}, ${Buffer.from(part.data, 'base64')}) RETURNING id`;
    cover_url = `/api/covers/${id}`;
  }
  return { cover_url, cover_credit: 'Imagem gerada por IA (Google)', cover_license: null, cover_source_url: null };
}

async function findCover(post) {
  try {
    const c = await commonsCover(post.image_query);
    if (c) return c;
  } catch (e) { console.warn(`  commons falhou: ${e.message}`); }
  try { return await generatedCover(post); } catch (e) { console.warn(`  capa gerada falhou: ${e.message}`); }
  return { cover_url: null, cover_credit: null, cover_license: null, cover_source_url: null };
}

// ---------- Pipeline ----------
async function save(post, cover, niche, item) {
  const base = slugify(post.title, { lower: true, strict: true, locale: 'pt' }).slice(0, 80) || 'post';
  for (const slug of [base, `${base}-${Date.now().toString(36)}`]) {
    const rows = await sql`
      INSERT INTO posts ${sql({
        title: post.title, slug, content: post.content, excerpt: post.excerpt, niche,
        tags: post.tags, meta_description: post.meta_description,
        source_url: item.link || null, source_article_id: item.id, ...cover,
      })}
      ON CONFLICT DO NOTHING RETURNING slug`;
    if (rows.length) return rows[0].slug;
    const [dup] = await sql`SELECT 1 FROM posts WHERE source_article_id = ${item.id}`;
    if (dup) return null; // outra execução já publicou
  }
  return null;
}

async function main() {
  // Rodízio entre nichos para não publicar só do primeiro feed.
  const queues = [];
  for (const [niche, urls] of Object.entries(FEEDS)) {
    const items = [];
    for (const url of urls) {
      try {
        items.push(...parseFeed(await (await http(url, { headers: { 'user-agent': USER_AGENT } }, 20_000)).text()).slice(0, 10));
      } catch (e) { console.warn(`feed falhou ${url}: ${e.message}`); }
    }
    const seen = items.length
      ? new Set((await sql`SELECT source_article_id FROM posts WHERE source_article_id IN ${sql(items.map((i) => i.id))}`)
          .map((r) => r.source_article_id))
      : new Set();
    queues.push({ niche, items: items.filter((i) => !seen.has(i.id)) });
  }

  let done = 0, failed = 0;
  while (done < MAX_POSTS && queues.some((q) => q.items.length)) {
    for (const q of queues) {
      const item = q.items.shift();
      if (!item || done >= MAX_POSTS) continue;
      try {
        console.log(`[${q.niche}] ${item.title}`);
        const post = await writePost(item, q.niche);
        const cover = await findCover(post);
        const slug = DRY ? '(dry-run)' : await save(post, cover, q.niche, item);
        console.log(`  -> ${slug ?? 'duplicado, ignorado'} | capa: ${cover.cover_credit ?? 'sem capa'}`);
        if (DRY) console.log(JSON.stringify({ ...post, ...cover }, null, 2));
        if (slug) done++;
      } catch (e) { failed++; console.error(`  erro: ${e.message}`); }
    }
  }
  console.log(`publicados: ${done}, falhas: ${failed}`);
  return done === 0 && failed > 0 ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const code = await main().catch((e) => { console.error(e.message); return 1; });
  await sql.end();
  process.exit(code);
}
