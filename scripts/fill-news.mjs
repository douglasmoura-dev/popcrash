// Preenche o PopCrash com notícias: lê feeds RSS, reescreve com um modelo da NVIDIA (API compatível com OpenAI)
// e grava direto na tabela posts. Roda como tarefa agendada no Coolify: `node scripts/fill-news.mjs`.
//
// Variáveis:
//   DATABASE_URL     (obrigatória) Postgres do PopCrash
//   NVIDIA_API_KEY   (obrigatória) chave de build.nvidia.com
//   NVIDIA_MODEL     (opcional) padrão meta/llama-3.3-70b-instruct
//   FEEDS            (opcional) JSON: [{"niche":"games","url":"https://..."}]
//   MAX_PER_FEED     (opcional) padrão 3 notícias novas por feed a cada execução
//   GEMINI_API_KEY   (opcional) gera a capa com o Google Imagen quando o Wikimedia Commons não acha nada
//   GOOGLE_IMAGE_MODEL (opcional) padrão imagen-4.0-fast-generate-001
//   COVERS_DIR       (opcional) pasta das capas geradas, padrão /app/data/covers (volume persistente)
//
// Capas: primeiro Wikimedia Commons (só CC0, domínio público, CC BY e CC BY-SA, com crédito),
// depois imagem gerada pelo Google Imagen, marcada como gerada por IA. Nunca usa a imagem da matéria original.
import postgres from 'postgres';
import slugify from 'slugify';
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const NVIDIA_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const MODEL = process.env.NVIDIA_MODEL || 'meta/llama-3.3-70b-instruct';
const MAX_PER_FEED = Number(process.env.MAX_PER_FEED || 3);

const DEFAULT_FEEDS = [
  { niche: 'games', url: 'https://www.theenemy.com.br/rss' },
  { niche: 'games', url: 'https://br.ign.com/feed.xml' },
  { niche: 'cultura_pop', url: 'https://www.omelete.com.br/rss' },
  { niche: 'cultura_pop', url: 'https://jovemnerd.com.br/feed/' },
  { niche: 'tech_ai', url: 'https://tecnoblog.net/feed/' },
  { niche: 'tech_ai', url: 'https://olhardigital.com.br/feed/' },
];

const FEEDS = process.env.FEEDS ? JSON.parse(process.env.FEEDS) : DEFAULT_FEEDS;

if (!process.env.DATABASE_URL || !process.env.NVIDIA_API_KEY) {
  console.error('Faltam DATABASE_URL e/ou NVIDIA_API_KEY');
  process.exit(1);
}

const db = postgres(process.env.DATABASE_URL, { max: 2 });

const decode = (s = '') =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();

const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? decode(m[1]) : '';
};

const stripHtml = (s = '') => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

function parseFeed(xml) {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  return blocks.map((b) => {
    const linkAttr = b.match(/<link[^>]*href="([^"]+)"/i);
    const link = tag(b, 'link') || (linkAttr ? linkAttr[1] : '');
    const body = tag(b, 'content:encoded') || tag(b, 'description') || tag(b, 'summary') || tag(b, 'content');
    return { title: tag(b, 'title'), link: link.trim(), text: stripHtml(body).slice(0, 6000) };
  }).filter((i) => i.title && i.link);
}

// Só deixa tags simples e remove todos os atributos: o conteúdo é renderizado como HTML no site.
const ALLOWED = new Set(['p', 'h2', 'h3', 'ul', 'ol', 'li', 'strong', 'em', 'b', 'i', 'blockquote', 'br']);
function sanitize(html = '') {
  return html
    .replace(/<(script|style|iframe|object|embed)[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/?([a-z0-9]+)[^>]*>/gi, (m, t) => {
      t = t.toLowerCase();
      if (!ALLOWED.has(t)) return '';
      return m.startsWith('</') ? `</${t}>` : `<${t}>`;
    });
}

async function rewrite(item, niche) {
  const res = await fetch(NVIDIA_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.5,
      max_tokens: 1800,
      messages: [
        {
          role: 'system',
          content:
            'Você é redator do PopCrash, site brasileiro de notícias de games, cultura pop e tecnologia. ' +
            'Reescreva a notícia em português do Brasil, com suas palavras, sem copiar frases da fonte e sem inventar fatos. ' +
            'Responda só com JSON válido: {"title":"...","excerpt":"até 200 caracteres","content":"HTML usando apenas <p>, <h2>, <ul>, <li>, <strong>, <em>","tags":["até 5"],"meta_description":"até 155 caracteres","image_query":"2 a 4 palavras em inglês para buscar uma foto do tema principal (jogo, pessoa, empresa, produto)","image_prompt":"descrição em inglês de uma ilustração editorial sobre o tema, sem texto, sem logotipos e sem rosto de pessoas reais"}',
        },
        { role: 'user', content: `Nicho: ${niche}\nTítulo original: ${item.title}\n\nTexto original:\n${item.text}` },
      ],
    }),
  });
  if (!res.ok) throw new Error(`NVIDIA ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const raw = data.choices?.[0]?.message?.content || '';
  const json = raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1);
  return JSON.parse(json);
}

const UA = 'PopCrashBot/1.0 (https://popcrash.com.br)';
const OK_LICENSE = /^(cc0|pd|cc-by-(sa-)?\d)/i;

async function commonsCover(query) {
  const params = new URLSearchParams({
    action: 'query', format: 'json', origin: '*', generator: 'search',
    gsrsearch: `${query} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '10',
    prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '1200',
  });
  const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, { headers: { 'User-Agent': UA } });
  if (!res.ok) return null;
  const pages = Object.values((await res.json()).query?.pages || {}).sort((a, b) => a.index - b.index);
  for (const p of pages) {
    const info = p.imageinfo?.[0];
    const meta = info?.extmetadata || {};
    const license = meta.License?.value || '';
    const short = meta.LicenseShortName?.value || '';
    if (!info?.thumburl || !(OK_LICENSE.test(license) || /public domain/i.test(short))) continue;
    const author = stripHtml(decode(meta.Artist?.value || '')).slice(0, 120) || 'Autor desconhecido';
    return {
      cover_url: info.thumburl,
      cover_credit: `${author} / Wikimedia Commons`,
      cover_license: short || license,
      cover_source_url: info.descriptionurl,
    };
  }
  return null;
}

const COVERS_DIR = process.env.COVERS_DIR || '/app/data/covers';
const IMAGE_MODEL = process.env.GOOGLE_IMAGE_MODEL || 'imagen-4.0-fast-generate-001';

async function googleCover(prompt) {
  if (!process.env.GEMINI_API_KEY || !prompt) return null;
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${IMAGE_MODEL}:predict`, {
    method: 'POST',
    headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ instances: [{ prompt }], parameters: { sampleCount: 1, aspectRatio: '16:9' } }),
  });
  if (!res.ok) throw new Error(`Google ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const pred = (await res.json()).predictions?.[0];
  if (!pred?.bytesBase64Encoded) return null;
  const ext = (pred.mimeType || 'image/png').includes('jpeg') ? 'jpg' : 'png';
  const file = `${randomUUID()}.${ext}`;
  mkdirSync(COVERS_DIR, { recursive: true });
  writeFileSync(`${COVERS_DIR}/${file}`, Buffer.from(pred.bytesBase64Encoded, 'base64'));
  return {
    cover_url: `/covers/${file}`,
    cover_credit: 'Imagem gerada por IA (Google Imagen)',
    cover_license: null,
    cover_source_url: null,
  };
}

async function findCover(query, prompt) {
  try {
    const found = query ? await commonsCover(query) : null;
    return found || (await googleCover(prompt));
  } catch (e) {
    console.error(`capa "${query}": ${e.message}`);
    return null;
  }
}

async function uniqueSlug(title) {
  const base = slugify(title, { lower: true, strict: true, locale: 'pt' }).slice(0, 90) || 'noticia';
  const [{ count }] = await db`SELECT COUNT(*)::int AS count FROM posts WHERE slug = ${base} OR slug LIKE ${base + '-%'}`;
  return count > 0 ? `${base}-${count}` : base;
}

let created = 0;
for (const feed of FEEDS) {
  try {
    const res = await fetch(feed.url, { headers: { 'User-Agent': 'PopCrashBot/1.0' }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const items = parseFeed(await res.text());
    let done = 0;
    for (const item of items) {
      if (done >= MAX_PER_FEED) break;
      const [exists] = await db`SELECT 1 FROM posts WHERE source_article_id = ${item.link} LIMIT 1`;
      if (exists) continue;
      try {
        const out = await rewrite(item, feed.niche);
        if (!out.title || !out.content) throw new Error('resposta sem title/content');
        const slug = await uniqueSlug(out.title);
        const cover = (await findCover(out.image_query, out.image_prompt)) || {};
        await db`
          INSERT INTO posts (title, slug, content, excerpt, cover_url, cover_credit, cover_license, cover_source_url,
                             niche, tags, meta_description, source_url, source_article_id)
          VALUES (${out.title}, ${slug}, ${sanitize(out.content)}, ${out.excerpt ?? null},
                  ${cover.cover_url ?? null}, ${cover.cover_credit ?? null}, ${cover.cover_license ?? null}, ${cover.cover_source_url ?? null},
                  ${feed.niche}, ${db.array((out.tags || []).slice(0, 5).map(String))},
                  ${out.meta_description ?? null}, ${item.link}, ${item.link})
        `;
        done++; created++;
        console.log(`+ [${feed.niche}] ${out.title}`);
      } catch (e) {
        console.error(`x ${item.link}: ${e.message}`);
      }
    }
  } catch (e) {
    console.error(`feed ${feed.url}: ${e.message}`);
  }
}

console.log(`Fim: ${created} notícia(s) nova(s).`);
await db.end();
