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

async function getJson(url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return res.json();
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
  return (data.items || [])
    .filter((i: any) => Number.isInteger(i.id))
    .slice(0, 6)
    .map((i: any) => promo(`https://cdn.cloudflare.steamstatic.com/steam/apps/${i.id}/header.jpg`, String(i.name), 'Steam',
      `https://store.steampowered.com/app/${i.id}/`));
}

const MS_CLIENT = '7F27B536-CF6B-4C65-8638-A0F8CBDFCA65';
async function xbox(q: string) {
  const data = await getJson(`https://www.microsoft.com/msstoreapiprod/api/autosuggest?market=pt-br&query=${encodeURIComponent(q)}&clientId=${MS_CLIENT}&sources=Iris-Products&counts=5`);
  const hits = (data.ResultSets?.[0]?.Suggests || []).filter((x: any) =>
    x.Source === 'Jogo' || x.Metas?.some((m: any) => m.Key === 'ProductType' && m.Value === 'Games')).slice(0, 4);
  const out = await Promise.all(hits.map(async (hit: any) => {
    const meta = (k: string) => hit.Metas?.find((m: any) => m.Key === k)?.Value;
    let url = https(meta('Icon'));
    const id = meta('BigCatalogId');
    if (id && /^[A-Z0-9]{12}$/.test(id)) {
      try {
        const cat = await getJson(`https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${id}&market=BR&languages=pt-br`);
        const imgs = cat.Products?.[0]?.LocalizedProperties?.[0]?.Images || [];
        const hero = ['SuperHeroArt', 'TitledHeroArt', 'Poster', 'BoxArt'].map((p) => imgs.find((i: any) => i.ImagePurpose === p)).find(Boolean);
        if (hero?.Uri) url = https(hero.Uri);
      } catch { /* fica com o ícone */ }
    }
    return isHttps(url) ? promo(url, String(hit.Title), 'Microsoft Store', hit.Url ? `https:${hit.Url}` : null) : null;
  }));
  return out.filter(Boolean) as CoverOption[];
}

async function nintendo(q: string) {
  const data = await getJson(`https://searching.nintendo-europe.com/pt/select?q=${encodeURIComponent(q)}&fq=type:GAME&rows=6&wt=json`);
  return (data.response?.docs || [])
    .filter((d: any) => d.image_url_h2x1_s || d.image_url)
    .map((g: any) => promo(https(g.image_url_h2x1_s || g.image_url), String(g.title), 'Nintendo',
      g.url ? `https://www.nintendo.com${g.url.startsWith('/') ? '' : '/'}${g.url}` : null))
    .filter((o: CoverOption) => isHttps(o.cover_url));
}

function* walk(root: unknown, maxDepth = 40, maxNodes = 50000): Generator<any> {
  const stack: [unknown, number][] = [[root, 0]];
  let seen = 0;
  while (stack.length && seen < maxNodes) {
    const [node, depth] = stack.pop()!;
    if (!node || typeof node !== 'object') continue;
    seen++;
    yield node;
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
    if (typeof n.name !== 'string' || !Array.isArray(n.media)) continue;
    const img = PS_ROLES.map((r) => n.media.find((m: any) => m?.role === r && m?.url)).find(Boolean);
    if (!isHttps(img?.url) || seen.has(img.url)) continue;
    seen.add(img.url);
    out.push(promo(img.url, n.name, 'PlayStation Store',
      n.id ? `https://store.playstation.com/pt-br/product/${encodeURIComponent(n.id)}` : null));
  }
  return out;
}

async function tmdb(q: string) {
  const token = process.env.TMDB_READ_TOKEN;
  if (!token) return [];
  const data = await getJson(`https://api.themoviedb.org/3/search/multi?query=${encodeURIComponent(q)}&language=pt-BR`,
    { headers: { Authorization: `Bearer ${token}` } });
  return (data.results || [])
    .filter((r: any) => (r.backdrop_path || r.poster_path) && ['movie', 'tv'].includes(r.media_type))
    .slice(0, 6)
    .map((m: any) => promo(`https://image.tmdb.org/t/p/${m.backdrop_path ? 'w1280' : 'w780'}${m.backdrop_path || m.poster_path}`,
      String(m.title || m.name), 'TMDB', `https://www.themoviedb.org/${m.media_type}/${m.id}`));
}

const ANILIST_QUERY = 'query($s:String){Page(perPage:6){media(search:$s){title{romaji english} bannerImage coverImage{extraLarge} siteUrl}}}';
async function anilist(q: string) {
  const data = await getJson('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: ANILIST_QUERY, variables: { s: q } }),
  });
  return (data.data?.Page?.media || [])
    .filter((x: any) => isHttps(x.bannerImage || x.coverImage?.extraLarge))
    .map((m: any) => promo(m.bannerImage || m.coverImage.extraLarge, String(m.title.english || m.title.romaji), 'AniList', m.siteUrl ?? null));
}

const OK_LICENSE = /^(cc0|pd|cc-by(-sa)?-\d)/i;
async function commons(q: string) {
  const params = new URLSearchParams({
    action: 'query', format: 'json', generator: 'search',
    gsrsearch: `${q} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '15',
    prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '1200',
  });
  const data = await getJson(`https://commons.wikimedia.org/w/api.php?${params}`, { headers: { 'User-Agent': UA } });
  const pages = Object.values(data.query?.pages || {}).sort((a: any, b: any) => a.index - b.index) as any[];
  const out: CoverOption[] = [];
  for (const p of pages) {
    const info = p.imageinfo?.[0];
    const meta = info?.extmetadata || {};
    const license = meta.License?.value || '';
    const short = meta.LicenseShortName?.value || '';
    if (!isHttps(info?.thumburl) || !(OK_LICENSE.test(license) || /public domain/i.test(short))) continue;
    const author = stripHtml(meta.Artist?.value || '').slice(0, 120) || 'Autor desconhecido';
    out.push({
      cover_url: info.thumburl,
      cover_credit: `${author} / Wikimedia Commons`,
      cover_license: short || license,
      cover_source_url: info.descriptionurl ?? null,
      label: String(p.title || '').replace(/^File:/, ''),
    });
  }
  return out.slice(0, 8);
}

async function openverse(q: string) {
  const data = await getJson(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&license_type=commercial&mature=false&page_size=12`);
  return (data.results || [])
    .filter((r: any) => isHttps(r.url) && (r.width || 0) >= 800 && (r.width || 0) >= (r.height || 0))
    .slice(0, 8)
    .map((img: any) => {
      const lic = `${String(img.license || '').toUpperCase()} ${img.license_version || ''}`.trim();
      return {
        cover_url: img.url,
        cover_credit: `${img.creator || 'autor desconhecido'} / ${img.source || 'Openverse'}`,
        cover_license: lic === 'PDM' || lic === 'CC0 1.0' ? 'domínio público' : lic,
        cover_source_url: img.foreign_landing_url ?? null,
        label: String(img.title || ''),
      };
    });
}

const SOURCES: [string, (q: string) => Promise<CoverOption[]>][] = [
  ['Steam', steam], ['Xbox', xbox], ['Nintendo', nintendo], ['PlayStation', playstation],
  ['TMDB', tmdb], ['AniList', anilist], ['Wikimedia Commons', commons], ['Openverse', openverse],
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
