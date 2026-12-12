// Busca de capas para o backoffice: as mesmas fontes do fill-news (lojas, catálogos, Commons, Openverse),
// mas devolvendo várias opções por fonte para o editor escolher. Todas trazem crédito.
export type CoverOption = {
  cover_url: string;
  cover_credit: string;
  cover_license: string;
  cover_source_url: string | null;
  label: string;
};
export type SourceResult = { source: string; items: CoverOption[]; error?: string };

const TIMEOUT = 8000;
const UA = 'PopCrashBot/1.0 (https://popcrash.com.br)';
const https = (u = '') => (u.startsWith('//') ? `https:${u}` : u);
const isHttps = (u: unknown): u is string => typeof u === 'string' && u.startsWith('https://');
const stripHtml = (s = '') => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

// JSON de APIs externas: lido com acessores que checam o tipo, sem `any`.
type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);
const obj = (v: unknown, k: string): Rec => (isRec(v) && isRec(v[k]) ? (v[k] as Rec) : {});
const list = (v: unknown, k: string): Rec[] => (isRec(v) && Array.isArray(v[k]) ? (v[k] as unknown[]).filter(isRec) : []);
const str = (v: unknown, k: string): string => (isRec(v) && typeof v[k] === 'string' ? (v[k] as string) : '');
const num = (v: unknown, k: string): number => (isRec(v) && typeof v[k] === 'number' ? (v[k] as number) : 0);

async function getJson(url: string, init: RequestInit = {}): Promise<Rec> {
  const res = await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  const data: unknown = await res.json();
  return isRec(data) ? data : {};
}

const promo = (url: string, name: string, source: string, page: string | null): CoverOption => ({
  cover_url: url,
  cover_credit: `${name} (divulgação / ${source})`,
  cover_license: 'material de divulgação',
  cover_source_url: page,
  label: name,
});

async function steam(q: string) {
  const data = await getJson(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(q)}&cc=br&l=portuguese`);
  return list(data, 'items')
    .filter((i) => Number.isInteger(i.id))
    .slice(0, 6)
    .map((i) => promo(`https://cdn.cloudflare.steamstatic.com/steam/apps/${num(i, 'id')}/header.jpg`, str(i, 'name'), 'Steam',
      `https://store.steampowered.com/app/${num(i, 'id')}/`));
}

const MS_CLIENT = '7F27B536-CF6B-4C65-8638-A0F8CBDFCA65';
async function xbox(q: string) {
  const data = await getJson(`https://www.microsoft.com/msstoreapiprod/api/autosuggest?market=pt-br&query=${encodeURIComponent(q)}&clientId=${MS_CLIENT}&sources=Iris-Products&counts=5`);
  const meta = (hit: Rec, k: string) => str(list(hit, 'Metas').find((m) => str(m, 'Key') === k), 'Value');
  const hits = list(list(data, 'ResultSets')[0], 'Suggests')
    .filter((x) => str(x, 'Source') === 'Jogo' || meta(x, 'ProductType') === 'Games')
    .slice(0, 4);
  const out = await Promise.all(hits.map(async (hit) => {
    let url = https(meta(hit, 'Icon'));
    const id = meta(hit, 'BigCatalogId');
    if (/^[A-Z0-9]{12}$/.test(id)) {
      try {
        const cat = await getJson(`https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${id}&market=BR&languages=pt-br`);
        const imgs = list(list(list(cat, 'Products')[0], 'LocalizedProperties')[0], 'Images');
        const hero = ['SuperHeroArt', 'TitledHeroArt', 'Poster', 'BoxArt'].map((p) => imgs.find((i) => str(i, 'ImagePurpose') === p)).find(Boolean);
        if (str(hero, 'Uri')) url = https(str(hero, 'Uri'));
      } catch { /* fica com o ícone */ }
    }
    const page = str(hit, 'Url');
    return isHttps(url) ? promo(url, str(hit, 'Title'), 'Microsoft Store', page ? `https:${page}` : null) : null;
  }));
  return out.filter((o): o is CoverOption => o !== null);
}

async function nintendo(q: string) {
  const data = await getJson(`https://searching.nintendo-europe.com/pt/select?q=${encodeURIComponent(q)}&fq=type:GAME&rows=6&wt=json`);
  return list(obj(data, 'response'), 'docs')
    .map((g) => {
      const page = str(g, 'url');
      return promo(https(str(g, 'image_url_h2x1_s') || str(g, 'image_url')), str(g, 'title'), 'Nintendo',
        page ? `https://www.nintendo.com${page.startsWith('/') ? '' : '/'}${page}` : null);
    })
    .filter((o) => isHttps(o.cover_url));
}

function* walk(root: unknown, maxDepth = 40, maxNodes = 50000): Generator<Rec> {
  const stack: [unknown, number][] = [[root, 0]];
  let seen = 0;
  while (stack.length && seen < maxNodes) {
    const [node, depth] = stack.pop()!;
    if (!node || typeof node !== 'object') continue;
    seen++;
    if (isRec(node)) yield node;
    if (depth < maxDepth) for (const v of Object.values(node)) stack.push([v, depth + 1]);
  }
}
const PS_ROLES = ['MASTER', 'GAMEHUB_COVER_ART', 'BACKGROUND', 'SCREENSHOT'];
async function playstation(q: string) {
  const res = await fetch(`https://store.playstation.com/pt-br/search/${encodeURIComponent(q)}`, {
    cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT),
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PopCrashBot/1.0; +https://popcrash.com.br)', 'Accept-Language': 'pt-BR' },
  });
  if (!res.ok) throw new Error(`store.playstation.com ${res.status}`);
  const json = (await res.text()).match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
  if (!json) return [];
  const out: CoverOption[] = [];
  const seen = new Set<string>();
  for (const n of walk(JSON.parse(json))) {
    if (out.length >= 6) break;
    const name = str(n, 'name');
    const media = list(n, 'media');
    if (!name || !media.length) continue;
    const url = PS_ROLES.map((r) => str(media.find((m) => str(m, 'role') === r && str(m, 'url')), 'url')).find(Boolean) ?? '';
    if (!isHttps(url) || seen.has(url)) continue;
    seen.add(url);
    const id = str(n, 'id');
    out.push(promo(url, name, 'PlayStation Store', id ? `https://store.playstation.com/pt-br/product/${encodeURIComponent(id)}` : null));
  }
  return out;
}

// TMDB: filmes e séries juntos (search/multi). Aceita o token v4 (TMDB_READ_TOKEN) ou a chave v3 (TMDB_API_KEY).
function tmdbAuth(): { qs: string; init: RequestInit } {
  const token = process.env.TMDB_READ_TOKEN;
  if (token) return { qs: '', init: { headers: { Authorization: `Bearer ${token}` } } };
  const key = process.env.TMDB_API_KEY;
  if (key) return { qs: `&api_key=${encodeURIComponent(key)}`, init: {} };
  throw new Error('TMDB_READ_TOKEN não configurado na Vercel');
}

async function tmdb(q: string) {
  const { qs, init } = tmdbAuth();
  const data = await getJson(`https://api.themoviedb.org/3/search/multi?query=${encodeURIComponent(q)}&language=pt-BR&include_adult=false${qs}`, init);
  return list(data, 'results')
    .filter((r) => (str(r, 'backdrop_path') || str(r, 'poster_path')) && ['movie', 'tv'].includes(str(r, 'media_type')))
    .slice(0, 6)
    .map((m) => {
      const backdrop = str(m, 'backdrop_path');
      const kind = str(m, 'media_type') === 'tv' ? 'série' : 'filme';
      const opt = promo(`https://image.tmdb.org/t/p/${backdrop ? 'w1280' : 'w780'}${backdrop || str(m, 'poster_path')}`,
        str(m, 'title') || str(m, 'name'), 'TMDB', `https://www.themoviedb.org/${str(m, 'media_type')}/${num(m, 'id')}`);
      return { ...opt, label: `${opt.label} (${kind})` };
    });
}

// RAWG: catálogo amplo de jogos (todas as plataformas). Só com RAWG_API_KEY.
async function rawg(q: string) {
  const key = process.env.RAWG_API_KEY;
  if (!key) throw new Error('RAWG_API_KEY não configurado na Vercel');
  const data = await getJson(`https://api.rawg.io/api/games?search=${encodeURIComponent(q)}&page_size=6&key=${encodeURIComponent(key)}`);
  return list(data, 'results')
    .filter((g) => isHttps(str(g, 'background_image')))
    .map((g) => promo(str(g, 'background_image'), str(g, 'name'), 'RAWG', `https://rawg.io/games/${encodeURIComponent(str(g, 'slug'))}`));
}

const ANILIST_QUERY = 'query($s:String){Page(perPage:6){media(search:$s){title{romaji english} bannerImage coverImage{extraLarge} siteUrl}}}';
async function anilist(q: string) {
  const data = await getJson('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: ANILIST_QUERY, variables: { s: q } }),
  });
  return list(obj(obj(data, 'data'), 'Page'), 'media')
    .map((m) => {
      const title = obj(m, 'title');
      return promo(str(m, 'bannerImage') || str(obj(m, 'coverImage'), 'extraLarge'), str(title, 'english') || str(title, 'romaji'),
        'AniList', str(m, 'siteUrl') || null);
    })
    .filter((o) => isHttps(o.cover_url));
}

const OK_LICENSE = /^(cc0|pd|cc-by(-sa)?-\d)/i;
async function commons(q: string) {
  const params = new URLSearchParams({
    action: 'query', format: 'json', generator: 'search',
    gsrsearch: `${q} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '15',
    prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '1200',
  });
  const data = await getJson(`https://commons.wikimedia.org/w/api.php?${params}`, { headers: { 'User-Agent': UA } });
  const pages = Object.values(obj(obj(data, 'query'), 'pages')).filter(isRec).sort((a, b) => num(a, 'index') - num(b, 'index'));
  const out: CoverOption[] = [];
  for (const p of pages) {
    const info = list(p, 'imageinfo')[0];
    const meta = obj(info, 'extmetadata');
    const license = str(obj(meta, 'License'), 'value');
    const short = str(obj(meta, 'LicenseShortName'), 'value');
    const thumb = str(info, 'thumburl');
    if (!isHttps(thumb) || !(OK_LICENSE.test(license) || /public domain/i.test(short))) continue;
    const author = stripHtml(str(obj(meta, 'Artist'), 'value')).slice(0, 120) || 'Autor desconhecido';
    out.push({
      cover_url: thumb,
      cover_credit: `${author} / Wikimedia Commons`,
      cover_license: short || license,
      cover_source_url: str(info, 'descriptionurl') || null,
      label: str(p, 'title').replace(/^File:/, ''),
    });
  }
  return out.slice(0, 8);
}

async function openverse(q: string) {
  const data = await getJson(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&license_type=commercial&mature=false&page_size=12`);
  return list(data, 'results')
    .filter((r) => isHttps(str(r, 'url')) && num(r, 'width') >= 800 && num(r, 'width') >= num(r, 'height'))
    .slice(0, 8)
    .map((img): CoverOption => {
      const lic = `${str(img, 'license').toUpperCase()} ${str(img, 'license_version')}`.trim();
      return {
        cover_url: str(img, 'url'),
        cover_credit: `${str(img, 'creator') || 'autor desconhecido'} / ${str(img, 'source') || 'Openverse'}`,
        cover_license: lic === 'PDM' || lic === 'CC0 1.0' ? 'domínio público' : lic,
        cover_source_url: str(img, 'foreign_landing_url') || null,
        label: str(img, 'title'),
      };
    });
}

const SOURCES: [string, (q: string) => Promise<CoverOption[]>][] = [
  ['Steam', steam], ['Xbox', xbox], ['Nintendo', nintendo], ['PlayStation', playstation],
  ['TMDB (filmes e séries)', tmdb], ['RAWG (jogos)', rawg], ['AniList', anilist], ['Wikimedia Commons', commons], ['Openverse', openverse],
];

export async function searchCovers(query: string): Promise<SourceResult[]> {
  const q = query.trim().slice(0, 120);
  if (!q) return [];
  const results = await Promise.allSettled(SOURCES.map(([, fn]) => fn(q)));
  return results.map((r, i) => ({
    source: SOURCES[i][0],
    items: r.status === 'fulfilled' ? r.value : [],
    error: r.status === 'rejected' ? String((r.reason as Error)?.message || r.reason).slice(0, 120) : undefined,
  }));
}
