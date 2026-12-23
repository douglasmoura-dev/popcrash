// Arte oficial de divulgação (capas de loja e catálogos públicos), sempre com crédito.
// Fontes sem chave: Steam, Xbox/Microsoft Store, Nintendo (eShop Europa), PlayStation Store (jogos); AniList (anime/mangá).
// A PS Store não tem API pública: a busca lê os dados da própria página e, se o formato mudar, simplesmente não acha nada.
// TMDB (filmes e séries): TMDB_READ_TOKEN no header ou, sem ele, TMDB_API_KEY. Sem nenhum, a fonte falha com aviso no log.
import { MIN_COVER_WIDTH } from './image-size.mjs';
import { siteOficialDeEmpresa } from './padrao-editorial.mjs';
const TIMEOUT = 15000;

// Algarismos romanos viram números e siglas comuns viram o nome ("GTA VI" = "Grand Theft Auto 6").
const ROMAN = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10', xi: '11', xii: '12' };
const ALIAS = [[/\bgta\b/g, 'grand theft auto'], [/\bkotor\b/g, 'knights of the old republic'], [/\bcod\b/g, 'call of duty']];
export const norm = (t = '') => ALIAS.reduce((acc, [re, to]) => acc.replace(re, to),
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' '))
  .split(/\s+/).map((w) => ROMAN[w] || w).filter((w) => w.length > 1 || /\d/.test(w));

// Bate se o nome inteiro está na busca ("Palworld update") ou se 2+ palavras coincidem.
// Palavras genéricas que a IA põe na busca de imagem e que não fazem parte do título.
const GENERIC_WORDS = new Set(['anime', 'manga', 'game', 'games', 'jogo', 'update', 'trailer', 'movie', 'film', 'filme',
  'series', 'serie', 'season', 'temporada', 'new', 'release', 'launch', 'gameplay', 'poster', 'cover', 'art', 'official',
  'ps5', 'ps4', 'xbox', 'switch', 'pc', 'nintendo', 'playstation', 'steam', 'the', 'remake', 'remaster', 'dlc',
  'screenshot', 'screenshots', 'logo', 'photo', 'image']);
const STOP = new Set(['the', 'of', 'no', 'de', 'do', 'da', 'and', 'e', 'a', 'o', 'to', 'in']);
const EDITION = new Set(['deluxe', 'edition', 'edicao', 'remastered', 'remasterizado', 'definitive', 'definitiva', 'complete',
  'completa', 'goty', 'ultimate', 'standard', 'padrao', 'gold', 'premium', 'bundle', 'collection', 'colecao', 'digital',
  'year', 'enhanced', 'director', 'directors', 'cut', 'hd', 'anniversary', 'aniversario', 'ps5', 'ps4', 'xbox', 'series',
  'x', 's', 'one', 'switch', 'pc', 'nintendo', 'version', 'versao']);
export function sameTitle(query, title) {
  const words = norm(query).filter((w) => !GENERIC_WORDS.has(w) && !STOP.has(w));
  const name = norm(title).filter((w) => !STOP.has(w) && !GENERIC_WORDS.has(w));
  if (words.length === 0 || name.length === 0) return false;
  // Nome inteiro do produto presente na busca ("Palworld update" -> "Palworld"), ou a busca inteira dentro
  // do nome ("Palworld" -> "Palworld Deluxe"). Palavras soltas em comum não bastam: "Star Wars KOTOR" não é "LEGO Star Wars".
  // Busca dentro do nome só vale se o que sobra for edição do mesmo jogo ("Deluxe", "Remastered"): "GTA" não é
  // "Grand Theft Auto V Enhanced" (sobra o 5) e "Star Wars" não é "Star Wars Galactic Racer".
  return name.every((w) => words.includes(w))
    || (words.every((w) => name.includes(w)) && name.every((w) => words.includes(w) || EDITION.has(w)));
}

// Para fotos de banco (Commons/Openverse): ao menos metade das palavras da busca no título/descrição da foto.
export function aboutQuery(query, text) {
  const words = norm(query).filter((w) => !GENERIC_WORDS.has(w) && !STOP.has(w));
  const have = new Set(norm(text));
  const hits = words.filter((w) => have.has(w)).length;
  return words.length > 0 && hits >= Math.ceil(words.length / 2);
}

const art = (url, name, source, page) => ({
  cover_url: url,
  cover_credit: `${name} (divulgação / ${source})`,
  cover_license: 'material de divulgação',
  cover_source_url: page,
});

// 23/12 (792, Halo + Warcraft no news.xbox.com): a fonte é o site oficial da empresa e a imagem de divulgação da
// própria notícia (og:image) é a melhor capa, antes da busca por assunto. Só site de empresa/estúdio, nunca veículo.
const meta = (html, prop) => {
  const tag = String(html).slice(0, 400_000).match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*>`, 'i'))?.[0] || '';
  return (tag.match(/content=["']([^"']+)["']/i)?.[1] || '').replace(/&amp;/g, '&').trim();
};
export function capaDaFonteOficial(sourceUrl = '', html = '') {
  if (!siteOficialDeEmpresa(sourceUrl) || !html) return null;
  const img = meta(html, 'og:image') || meta(html, 'twitter:image');
  if (!img) return null;
  let url;
  try { url = new URL(img, sourceUrl); } catch { return null; }
  if (url.protocol !== 'https:') return null;
  const site = new URL(sourceUrl).hostname.replace(/^www\./, '');
  const titulo = meta(html, 'og:title').replace(/[<>]/g, '').slice(0, 120) || site;
  return art(url.href, titulo, site, sourceUrl);
}

// Espaça as chamadas para o mesmo host (no mínimo 1 s entre elas) para não sobrecarregar as APIs públicas.
const lastCall = new Map();
async function politeFetch(url, init = {}) {
  const host = new URL(url).host;
  const wait = (lastCall.get(host) || 0) + 1000 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall.set(host, Date.now());
  return fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT) });
}

async function getJson(url, init = {}) {
  const res = await politeFetch(url, init);
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return res.json();
}

async function steam(query) {
  const data = await getJson(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(query)}&cc=br&l=portuguese`);
  const item = (data.items || []).find((i) => Number.isInteger(i.id) && sameTitle(query, i.name));
  if (!item) return null;
  // Jogos novos têm a arte num caminho com hash: o endereço certo vem do appdetails (o antigo .../header.jpg dá 404).
  const details = await getJson(`https://store.steampowered.com/api/appdetails?appids=${item.id}&filters=basic`);
  const header = details?.[item.id]?.data?.header_image;
  if (typeof header !== 'string' || !header.startsWith('https://')) return null;
  // header_image tem só 460px: tenta antes a arte grande (library_hero, 1920px), no caminho com hash e no antigo.
  const page = `https://store.steampowered.com/app/${item.id}/`;
  const hero = header.split('?')[0].replace(/header\.jpg$/, 'library_hero.jpg');
  const plain = `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${item.id}/library_hero.jpg`;
  return [...new Set([hero, plain, header])].map((u) => art(u, item.name, 'Steam', page));
}

// TMDB. Token v4 no header; sem ele, chave v3 na query (o TMDB só aceita assim). A URL não vai para log.
async function tmdbGet(path, extra = {}) {
  const params = new URLSearchParams({ language: 'pt-BR', ...extra });
  const token = process.env.TMDB_READ_TOKEN;
  const init = token ? { headers: { Authorization: `Bearer ${token}` } } : {};
  if (!token) {
    if (!process.env.TMDB_API_KEY) throw new Error('TMDB_READ_TOKEN/TMDB_API_KEY não configurado');
    params.set('api_key', process.env.TMDB_API_KEY);
  }
  return getJson(`https://api.themoviedb.org/3/${path}?${params}`, init);
}
export const tmdbSearch = (kind, query) => tmdbGet(`search/${kind}`, { query, include_adult: 'false' });

// Galeria (#77): imagens de divulgação equivalentes (mesma proporção) do jogo ou título, com crédito e página.
// Steam: capturas de tela da loja. TMDB: cenas (backdrops) do filme ou série.
export async function steamScreenshots(name) {
  const data = await getJson(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(name)}&cc=br&l=portuguese`);
  const item = (data.items || []).find((i) => Number.isInteger(i.id) && sameTitle(name, i.name));
  if (!item) return [];
  const details = await getJson(`https://store.steampowered.com/api/appdetails?appids=${item.id}&filters=screenshots`);
  const shots = details?.[item.id]?.data?.screenshots;
  const page = `https://store.steampowered.com/app/${item.id}/`;
  return (Array.isArray(shots) ? shots : [])
    .map((sh) => sh?.path_full)
    .filter((u) => typeof u === 'string' && u.startsWith('https://'))
    .slice(0, 6)
    .map((url, i) => ({ url: url.split('?')[0], alt: `Cena de ${item.name} (${i + 1})`, credito: `${item.name} / Steam`, licenca: 'Divulgação', pagina: page }));
}

export async function tmdbStills(name) {
  const data = await tmdbSearch('multi', name);
  const m = (data.results || []).find((r) => ['movie', 'tv'].includes(r.media_type)
    && [r.title, r.name, r.original_title, r.original_name].some((t) => t && sameTitle(name, t)));
  if (!m) return [];
  const imgs = await tmdbGet(`${m.media_type}/${m.id}/images`, { include_image_language: 'null' });
  const title = m.title || m.name;
  return (imgs.backdrops || [])
    .filter((b) => /^\/[\w-]+\.jpg$/.test(b.file_path || '') && b.aspect_ratio > 1.7 && b.aspect_ratio < 1.8)
    .slice(0, 6)
    .map((b, i) => ({ url: `https://image.tmdb.org/t/p/w780${b.file_path}`, alt: `Cena de ${title} (${i + 1})`, credito: `${title} / TMDB`, licenca: 'Divulgação',
      pagina: `https://www.themoviedb.org/${m.media_type}/${m.id}` }));
}

// Galeria de vários títulos (Douglas, 14/12): uma imagem oficial (backdrop do TMDB) de cada filme/série citado,
// só quando o nome bate com o título do TMDB (pt-BR ou original). Legenda = nome do título.
export async function tmdbImagemDoTitulo(name) {
  const data = await tmdbSearch('multi', name);
  const m = (data.results || []).find((r) => r.backdrop_path && /^\/[\w-]+\.jpg$/.test(r.backdrop_path) && ['movie', 'tv'].includes(r.media_type)
    && [r.title, r.name, r.original_title, r.original_name].some((t) => t && sameTitle(name, t)));
  if (!m) return null;
  const title = m.title || m.name;
  return { url: `https://image.tmdb.org/t/p/w780${m.backdrop_path}`, alt: `Imagem de ${title}`, legenda: title, credito: `${title} / TMDB`,
    licenca: 'Divulgação', pagina: `https://www.themoviedb.org/${m.media_type}/${m.id}` };
}

// Filmes e séries juntos (search/multi).
async function tmdb(query) {
  const data = await tmdbSearch('multi', query);
  const m = (data.results || []).find((r) => (r.backdrop_path || r.poster_path)
    && ['movie', 'tv'].includes(r.media_type)
    && [r.title, r.name, r.original_title, r.original_name].some((t) => t && sameTitle(query, t)));
  if (!m) return null;
  const size = m.backdrop_path ? 'w1280' : 'w780';
  return art(`https://image.tmdb.org/t/p/${size}${m.backdrop_path || m.poster_path}`, m.title || m.name, 'TMDB',
    `https://www.themoviedb.org/${m.media_type}/${m.id}`);
}



const https = (u = '') => (u.startsWith('//') ? `https:${u}` : u);

// Xbox / Microsoft Store: busca pública da loja e depois o catálogo para pegar a arte larga (hero).
const MS_CLIENT = '7F27B536-CF6B-4C65-8638-A0F8CBDFCA65';
async function xbox(query) {
  const data = await getJson(`https://www.microsoft.com/msstoreapiprod/api/autosuggest?market=pt-br&query=${encodeURIComponent(query)}&clientId=${MS_CLIENT}&sources=Iris-Products&counts=5`);
  const hit = (data.ResultSets?.[0]?.Suggests || []).find((x) => x.Source === 'Jogo' || x.Metas?.some((m) => m.Key === 'ProductType' && m.Value === 'Games'));
  if (!hit || !sameTitle(query, hit.Title)) return null;
  const id = hit.Metas?.find((m) => m.Key === 'BigCatalogId')?.Value;
  let url = https(hit.Metas?.find((m) => m.Key === 'Icon')?.Value);
  if (id && /^[A-Z0-9]{12}$/.test(id)) {
    try {
      const cat = await getJson(`https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${id}&market=BR&languages=pt-br`);
      const imgs = cat.Products?.[0]?.LocalizedProperties?.[0]?.Images || [];
      const hero = ['SuperHeroArt', 'TitledHeroArt', 'Poster', 'BoxArt'].map((p) => imgs.find((i) => i.ImagePurpose === p)).find(Boolean);
      if (hero?.Uri) url = https(hero.Uri);
    } catch { /* fica com o ícone da busca */ }
  }
  return url ? art(url, hit.Title, 'Microsoft Store', `https:${hit.Url}`) : null;
}

// Nintendo: busca pública da eShop europeia (Solr), com a arte horizontal 2:1 do jogo.
async function nintendo(query) {
  const data = await getJson(`https://searching.nintendo-europe.com/pt/select?q=${encodeURIComponent(query)}&fq=type:GAME&rows=5&wt=json`);
  const g = (data.response?.docs || []).find((d) => (d.image_url_h2x1_s || d.image_url) && sameTitle(query, d.title));
  if (!g) return null;
  const page = g.url ? `https://www.nintendo.com${g.url.startsWith('/') ? '' : '/'}${g.url}` : 'https://www.nintendo.com/pt-pt/';
  // A Nintendo serve a mesma arte em vários tamanhos: troca a de 500px pela de 1600px (a checagem de tamanho confere).
  const url = https(g.image_url_h2x1_s || g.image_url);
  const big = url.replace(/image\d+w(\.\w+)$/, 'image1600w$1');
  return [...new Set([big, url])].map((u) => art(u, g.title, 'Nintendo', page));
}

// PlayStation Store: não tem API pública; lê os dados que a própria página de busca já traz (__NEXT_DATA__).
// Percorre o JSON sem recursão, com limite de profundidade e de nós.
function* walk(root, maxDepth = 40, maxNodes = 50000) {
  const stack = [[root, 0]];
  let seen = 0;
  while (stack.length && seen < maxNodes) {
    const [node, depth] = stack.pop();
    if (!node || typeof node !== 'object') continue;
    seen++;
    yield node;
    if (depth < maxDepth) for (const v of Object.values(node)) stack.push([v, depth + 1]);
  }
}
const PS_ROLES = ['MASTER', 'GAMEHUB_COVER_ART', 'BACKGROUND', 'SCREENSHOT'];
async function playstation(query) {
  const res = await politeFetch(`https://store.playstation.com/pt-br/search/${encodeURIComponent(query)}`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PopCrashBot/1.0; +https://popcrash.com.br)', 'Accept-Language': 'pt-BR' },
  });
  if (!res.ok) throw new Error(`store.playstation.com ${res.status}`);
  const html = await res.text();
  const json = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
  if (!json) return null;
  for (const n of walk(JSON.parse(json))) {
    if (typeof n.name !== 'string' || !Array.isArray(n.media) || !sameTitle(query, n.name)) continue;
    const img = PS_ROLES.map((r) => n.media.find((m) => m?.role === r && m?.url)).find(Boolean);
    if (img?.url?.startsWith('https://')) {
      return art(img.url, n.name, 'PlayStation Store', n.id ? `https://store.playstation.com/pt-br/product/${encodeURIComponent(n.id)}` : 'https://store.playstation.com/pt-br/');
    }
  }
  return null;
}

// Epic Games Store: busca do catálogo (GraphQL público da loja), arte larga oficial (OfferImageWide).
export const EPIC_QUERY = 'query searchStoreQuery($keywords:String,$country:String!,$locale:String,$count:Int){Catalog{searchStore(keywords:$keywords,country:$country,locale:$locale,count:$count,category:"games/edition/base"){elements{title productSlug urlSlug keyImages{type url} catalogNs{mappings(pageType:"productHome"){pageSlug}} offerMappings{pageSlug}}}}}';
const EPIC_WIDE = ['OfferImageWide', 'DieselStoreFrontWide', 'featuredMedia', 'DieselGameBoxWide'];
const EPIC_HOST = /^https:\/\/([a-z0-9-]+\.)*(epicgames\.com|unrealengine\.com)\//i;
/** Do JSON da busca da Epic: a 1ª oferta com o mesmo título e arte larga num host da Epic. */
export function epicPick(data, query) {
  const els = data?.data?.Catalog?.searchStore?.elements || [];
  for (const e of els) {
    if (typeof e?.title !== 'string' || !sameTitle(query, e.title)) continue;
    const imgs = Array.isArray(e.keyImages) ? e.keyImages : [];
    const img = EPIC_WIDE.map((t) => imgs.find((i) => i?.type === t && EPIC_HOST.test(i?.url || ''))).find(Boolean);
    if (!img) continue;
    const slug = e.catalogNs?.mappings?.[0]?.pageSlug || e.offerMappings?.[0]?.pageSlug || e.productSlug || e.urlSlug;
    const page = slug && /^[a-z0-9-]+$/i.test(slug) ? `https://store.epicgames.com/pt-BR/p/${slug}` : 'https://store.epicgames.com/pt-BR/';
    return { url: img.url, title: e.title, page };
  }
  return null;
}
// A Epic não tem busca pública para servidor: graphql.epicgames.com dá 404 e store/launcher.store.epicgames.com dão
// 403 (Cloudflare) fora do navegador (14/12). Fica fora da cadeia; EPIC_GRAPHQL_URLS="url,url" religa sem deploy.
// Quando um endpoint responde 403/404/405/410, não insiste nele na mesma rodada (sem log repetido).
export const EPIC_ENDPOINTS = (process.env.EPIC_GRAPHQL_URLS || '')
  .split(',').map((u) => u.trim()).filter((u) => /^https:\/\/([a-z0-9-]+\.)*epicgames\.com\//i.test(u));
const epicDead = new Set();
const GONE = / (403|404|405|410)$/;
/** Busca no catálogo da Epic pelo 1º endpoint vivo. null quando nenhum responde (a fonte é pulada). */
export async function epicSearch(query, fetchJson = getJson, endpoints = EPIC_ENDPOINTS, dead = epicDead) {
  let last = null;
  for (const url of endpoints) {
    if (dead.has(url)) continue;
    try {
      const data = await fetchJson(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query: EPIC_QUERY, variables: { keywords: query, country: 'BR', locale: 'pt-BR', count: 5 } }),
      });
      if (data?.data?.Catalog) return data;
      last = new Error(`${new URL(url).host} sem Catalog`);
      dead.add(url);
    } catch (e) {
      last = e;
      if (GONE.test(e.message)) dead.add(url);
    }
  }
  if (last && endpoints.every((u) => dead.has(u))) {
    console.error(`capa epic: nenhum endpoint respondeu (${last.message}); Epic pulada nesta rodada`);
  }
  return null;
}
async function epic(query) {
  const data = await epicSearch(query);
  const hit = data && epicPick(data, query);
  return hit ? art(hit.url, hit.title, 'Epic Games Store', hit.page) : null;
}

const ANILIST_QUERY = 'query($s:String){Page(perPage:5){media(search:$s){title{romaji english} bannerImage coverImage{extraLarge} siteUrl}}}';
async function anilist(query) {
  const data = await getJson('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: ANILIST_QUERY, variables: { s: query } }),
  });
  const m = (data.data?.Page?.media || []).find((x) => (x.bannerImage || x.coverImage?.extraLarge)
    && (sameTitle(query, x.title?.english || '') || sameTitle(query, x.title?.romaji || '')));
  return m ? art(m.bannerImage || m.coverImage.extraLarge, m.title.english || m.title.romaji, 'AniList', m.siteUrl) : null;
}

// Todas as fontes valem para qualquer matéria (série, jogo, filme, anime...): a categoria só define a ordem.
const EPIC = EPIC_ENDPOINTS.length ? [epic] : [];
const ALL = [steam, ...EPIC, xbox, nintendo, playstation, tmdb, anilist];
const FIRST = { games: [steam, ...EPIC, xbox, nintendo, playstation], animes: [anilist, tmdb], cultura_pop: [tmdb, anilist], filmes: [tmdb] };
const SOURCES = Object.fromEntries(['games', 'animes', 'cultura_pop', 'filmes', 'tech_ai'].map((n) => {
  const first = FIRST[n] || [];
  return [n, [...first, ...ALL.filter((f) => !first.includes(f))]];
}));

// accept(capa): confere a capa (modelo de visão); se recusar, tenta a próxima fonte.
export async function officialArt(query, niche, accept = async () => true) {
  for (const source of SOURCES[niche] || ALL) {
    try {
      // Uma fonte pode devolver várias artes (ex.: Steam grande e pequena): fica a primeira aceita.
      for (const found of [].concat((await source(query)) || [])) {
        if (await accept(found, false, true)) return found;
      }
    } catch (e) {
      console.error(`capa ${source.name} "${query}": ${e.message}`);
    }
  }
  return null;
}

// Banco de imagens livres (Openverse: fotos com licença CC/domínio público de várias fontes), com crédito do autor.
// Termos concretos: "technology" sozinho trazia foto de político em escritório.
const GENERIC = { games: 'video game controller', animes: 'manga books', cultura_pop: 'comic books', filmes: 'movie theater', tech_ai: 'circuit board' };
const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map(([, x]) => x);
const stockCover = (img) => {
  const lic = `${(img.license || '').toUpperCase()} ${img.license_version || ''}`.trim();
  return {
    cover_url: img.url,
    cover_credit: `${img.creator || 'autor desconhecido'} / ${img.source || 'Openverse'}`,
    cover_license: lic === 'PDM' || lic === 'CC0 1.0' ? 'domínio público' : lic,
    cover_source_url: img.foreign_landing_url || null,
  };
};

// Fotos do Openverse para o termo: só as do tema (título/tags), em ordem aleatória para não repetir sempre a mesma.
async function openverse(q) {
  const data = await getJson(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&license_type=commercial&mature=false&page_size=20`);
  const big = (data.results || []).filter((r) => r.url?.startsWith('https://') && (r.width || 0) >= MIN_COVER_WIDTH && (r.width || 0) >= (r.height || 0));
  return shuffle(big.filter((r) => aboutQuery(q, `${r.title || ''} ${(r.tags || []).map((t) => t.name).join(' ')}`))).map(stockCover);
}

// Pexels (licença Pexels: uso comercial grátis, crédito recomendado). Só com PEXELS_API_KEY.
async function pexels(q) {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return [];
  const data = await getJson(`https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&orientation=landscape&per_page=15`,
    { headers: { Authorization: key } });
  return shuffle((data.photos || []).filter((p) => p.src?.large2x?.startsWith('https://') && aboutQuery(q, p.alt || '')))
    .map((p) => ({
      cover_url: p.src.large2x,
      cover_credit: `${p.photographer || 'autor desconhecido'} / Pexels`,
      cover_license: 'licença Pexels',
      cover_source_url: p.url || null,
    }));
}

// Unsplash (licença Unsplash: uso comercial grátis). Só com UNSPLASH_ACCESS_KEY.
// As regras da API pedem avisar o download quando a foto é usada (download_location).
async function unsplash(q) {
  const key = process.env.UNSPLASH_ACCESS_KEY;
  if (!key) return [];
  const data = await getJson(`https://api.unsplash.com/search/photos?query=${encodeURIComponent(q)}&orientation=landscape&per_page=15`,
    { headers: { Authorization: `Client-ID ${key}`, 'Accept-Version': 'v1' } });
  return shuffle((data.results || []).filter((p) => p.urls?.regular?.startsWith('https://')
    && aboutQuery(q, `${p.alt_description || ''} ${p.description || ''}`)))
    .map((p) => ({
      // regular tem 1080px: pede 1600px da original (URL dinâmica do Unsplash).
      cover_url: p.urls.raw?.startsWith('https://') ? `${p.urls.raw}&w=1600&fit=max&q=80` : p.urls.regular,
      cover_credit: `${p.user?.name || 'autor desconhecido'} / Unsplash`,
      cover_license: 'licença Unsplash',
      cover_source_url: p.links?.html || null,
      onUse: () => p.links?.download_location?.startsWith('https://api.unsplash.com/')
        && politeFetch(p.links.download_location, { headers: { Authorization: `Client-ID ${key}` } }).catch(() => {}),
    }));
}

// Bancos em ordem de qualidade: Pexels e Unsplash (se houver chave) antes do Openverse.
const STOCK = [pexels, unsplash, openverse];

async function stockCandidates(q) {
  const all = [];
  for (const source of STOCK) {
    try {
      all.push(...(await source(q)).slice(0, 4));
    } catch (e) {
      console.error(`capa ${source.name} "${q}": ${e.message}`);
    }
  }
  return all;
}

// Primeiro foto do tema; senão uma foto genérica da categoria. Cada uma passa por accept(capa, genérica).
// used: capas já usadas em outras matérias (a mesma foto de banco não se repete).
// specific = true (capa múltipla e troca por foto real): só o próprio assunto; sem a foto genérica da categoria
// (ex.: plateia de cinema em toda matéria de filmes), que entrava como "foto do meio" e não tinha nada com a matéria.
export async function freeStock(query, niche, accept = async () => true, used = new Set(), { specific = false } = {}) {
  const terms = [[query, false], ...(specific ? [] : [[GENERIC[niche] || 'news', true]])].filter(([q]) => q);
  for (const [q, generic] of terms) {
    for (const { onUse, ...cover } of (await stockCandidates(q)).filter((c) => !used.has(c.cover_url)).slice(0, 6)) {
      if (await accept(cover, generic)) {
        onUse?.();
        return cover;
      }
    }
  }
  return null;
}
