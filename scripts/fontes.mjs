// Fontes de notícia do fill-news (21/12: consertar Omelete, Jovem Nerd e The Enemy; mais fontes BR e oficiais).
// Cada fonte tenta, em ordem: url, alt (endereços alternativos), o RSS anunciado na home e, por último, a lista
// de links de uma página (listing), para site que não publica RSS. Nunca desliga a checagem de TLS.
import { isPublicHttps } from './safe-url.mjs';

export const DEFAULT_FEEDS = [
  // The Enemy: o certificado do www falhou (cadeia incompleta); tenta o domínio sem www e o /feed antes de desistir.
  { niche: 'games', url: 'https://www.theenemy.com.br/rss', alt: ['https://theenemy.com.br/rss', 'https://www.theenemy.com.br/feed'] },
  { niche: 'games', url: 'https://br.ign.com/feed.xml' },
  { niche: 'games', url: 'https://www.criticalhits.com.br/feed/' },
  { niche: 'games', url: 'https://www.gameblast.com.br/feeds/posts/default' },
  { niche: 'tech_ai', url: 'https://meiobit.com/feed/' },
  // Omelete tirou o RSS (404 em /rss) e a home não anuncia outro: lê a lista de notícias da própria página.
  { niche: 'cultura_pop', url: 'https://www.omelete.com.br/rss', alt: ['https://www.omelete.com.br/feed'], listing: 'https://www.omelete.com.br/' },
  // Jovem Nerd: /feed/ deu 404; o rodapé aponta /paginas/rss-2 e a lista de notícias fica como reserva.
  { niche: 'cultura_pop', url: 'https://jovemnerd.com.br/feed/', alt: ['https://jovemnerd.com.br/paginas/rss-2', 'https://jovemnerd.com.br/feed'], listing: 'https://jovemnerd.com.br/noticias/' },
  { niche: 'cultura_pop', url: 'https://legiaodosherois.com.br/feed' },
  { niche: 'cultura_pop', url: 'https://www.mixdeseries.com.br/feed/' },
  { niche: 'tech_ai', url: 'https://tecnoblog.net/feed/' },
  { niche: 'tech_ai', url: 'https://olhardigital.com.br/feed/' },
  { niche: 'tech_ai', url: 'https://canaltech.com.br/rss/' },
  { niche: 'filmes', url: 'https://www.adorocinema.com/rss/noticias.xml' },
  { niche: 'filmes', url: 'https://cinepop.com.br/feed/' },
  { niche: 'filmes', url: 'https://pipocamoderna.com.br/feed/' },
  { niche: 'tech_ai', url: 'https://rss.tecmundo.com.br/feed' },
  { niche: 'tech_ai', url: 'https://g1.globo.com/rss/g1/tecnologia/' },
  { niche: 'cultura_pop', url: 'https://g1.globo.com/rss/g1/pop-arte/' },
  // Animes: sites brasileiros (JBox cobre dublagem e estreias no Brasil).
  { niche: 'animes', url: 'https://www.jbox.com.br/feed/' },
  { niche: 'animes', url: 'https://www.animeunited.com.br/feed/' },
  { niche: 'animes', url: 'https://www.intoxianime.com/feed/' },
  { niche: 'animes', url: 'https://animenew.com.br/feed/' },
  // Fontes oficiais (lojas, plataformas e estúdios): anúncio de primeira mão. intl: a notícia vale mesmo sem
  // ligação com o Brasil; official: a matéria cita a empresa como fonte primária.
  { niche: 'games', url: 'https://blog.br.playstation.com/feed/', intl: true, official: true },
  { niche: 'games', url: 'https://news.xbox.com/pt-br/feed/', intl: true, official: true },
  { niche: 'games', url: 'https://blog.playstation.com/feed/', intl: true, official: true },
  { niche: 'games', url: 'https://news.xbox.com/en-us/feed/', intl: true, official: true },
  { niche: 'games', url: 'https://news.blizzard.com/pt-br/rss', intl: true, official: true },
  { niche: 'animes', url: 'https://www.crunchyroll.com/news/rss', intl: true, official: true },
  // Fontes de fora (Douglas 14/12): a notícia internacional vem da origem, antes dos sites BR repostarem.
  // intl: aceita notícia sem ligação com o Brasil; o texto sai em português, com ângulo para o leitor daqui.
  { niche: 'games', url: 'https://kotaku.com/rss', intl: true },
  { niche: 'games', url: 'https://www.ign.com/rss/articles/feed', intl: true },
  { niche: 'games', url: 'https://www.gamespot.com/feeds/news/', intl: true },
  { niche: 'games', url: 'https://www.polygon.com/rss/index.xml', intl: true },
  { niche: 'games', url: 'https://www.eurogamer.net/feed', intl: true },
  { niche: 'games', url: 'https://www.videogameschronicle.com/feed/', intl: true },
  { niche: 'games', url: 'https://www.pcgamer.com/rss/', intl: true },
  { niche: 'games', url: 'https://www.nintendolife.com/feeds/latest', intl: true },
  { niche: 'filmes', url: 'https://variety.com/feed/', intl: true },
  { niche: 'filmes', url: 'https://deadline.com/feed/', intl: true },
  { niche: 'filmes', url: 'https://www.hollywoodreporter.com/feed/', intl: true },
  { niche: 'filmes', url: 'https://collider.com/feed/', intl: true },
  { niche: 'animes', url: 'https://www.animenewsnetwork.com/all/rss.xml', intl: true },
  { niche: 'tech_ai', url: 'https://www.theverge.com/rss/index.xml', intl: true },
  { niche: 'tech_ai', url: 'https://feeds.arstechnica.com/arstechnica/index', intl: true },
  { niche: 'tech_ai', url: 'https://techcrunch.com/feed/', intl: true },
  { niche: 'tech_ai', url: 'https://www.engadget.com/rss.xml', intl: true },
];

// Sites que o Douglas pediu para não usar como fonte, nem via FEEDS.
export const BLOCKED = /(^|\.)cinemacomrapadura\.com\.br$/i;

const hostOk = (url) => isPublicHttps(url) && !BLOCKED.test(new URL(url).hostname);

// FEEDS só aceita https público (sem IP, localhost ou nomes internos), para não virar SSRF. alt e listing passam
// pela mesma regra; o que não passa sai da fonte (a fonte continua com o que sobrou).
export function validFeeds(list, log = console.error) {
  return (Array.isArray(list) ? list : []).flatMap((f) => {
    if (typeof f?.niche !== 'string' || !hostOk(f?.url)) { log(`feed ignorado: ${f?.url}`); return []; }
    const alt = (Array.isArray(f.alt) ? f.alt : []).filter((u) => typeof u === 'string' && hostOk(u));
    const listing = typeof f.listing === 'string' && hostOk(f.listing) ? f.listing : undefined;
    return [{ ...f, alt, listing }];
  });
}

export const isFeedXml = (body = '') => /<(rss|feed|rdf:RDF)\b/i.test(body);

// Acha o RSS anunciado numa página (<link rel="alternate" type="application/rss+xml">).
export function feedLinkIn(html = '', base) {
  for (const t of html.match(/<link\b[^>]*>/gi) || []) {
    if (!/rel=["']?alternate/i.test(t) || !/application\/(rss|atom)\+xml/i.test(t)) continue;
    const href = t.match(/href=["']([^"']+)["']/i)?.[1];
    if (href) { try { return new URL(href.replace(/&amp;/g, '&'), base).href; } catch { /* href inválido */ } }
  }
  return null;
}

// Caminho que parece matéria: slug com 4+ palavras separadas por hífen (fora de tag, autor, categoria e busca).
const NAO_MATERIA = /\/(tag|tags|autor|autores|author|categoria|category|busca|search|page|pagina|paginas|videos?|podcasts?|newsletter|login)\//i;
export function articleLinks(html = '', base, max = 6) {
  const host = new URL(base).hostname;
  const seen = new Set();
  const out = [];
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#?]+)[^"']*["']/gi)) {
    let u;
    try { u = new URL(m[1].replace(/&amp;/g, '&'), base); } catch { continue; }
    if (u.hostname !== host || !hostOk(u.href)) continue;
    const path = u.pathname.replace(/\/+$/, '');
    const slug = path.split('/').pop() || '';
    if (NAO_MATERIA.test(`${path}/`) || slug.split('-').length < 4) continue;
    const href = `${u.origin}${path}`;
    if (seen.has(href)) continue;
    seen.add(href);
    out.push(href);
    if (out.length >= max) break;
  }
  return out;
}

// Log da fonte: só mensagem curta e código do erro (sem stack, sem corpo da resposta, sem headers).
const motivo = (e) => String(e?.cause?.code ? `${e.message} (${e.cause.code})` : e?.message || 'erro').slice(0, 120);

// Uma tentativa de RSS: { items } se veio feed, { found } se veio HTML que anuncia outro RSS, null se falhou.
async function tentarFeed(url, { fetchFeed, parseFeed }, erros) {
  let res;
  try { res = await fetchFeed(url); } catch (e) { erros.push(`${url}: ${motivo(e)}`); return null; }
  if (!res.ok) { erros.push(`${url}: HTTP ${res.status}`); return null; }
  const body = await res.text();
  if (isFeedXml(body)) return { items: parseFeed(body), via: url };
  erros.push(`${url}: resposta não é RSS`);
  const found = feedLinkIn(body.slice(0, 300_000), url);
  return found && hostOk(found) ? { found } : null;
}

// Endereços de RSS em ordem: url, alt, home; um RSS anunciado numa página entra logo em seguida.
async function viaRss(feed, deps, erros) {
  const tried = new Set();
  const queue = [feed.url, ...(feed.alt || []), new URL('/', feed.url).href];
  while (queue.length) {
    const url = queue.shift();
    if (tried.has(url)) continue;
    tried.add(url);
    const r = await tentarFeed(url, deps, erros);
    if (r?.items) return r;
    if (r?.found) queue.unshift(r.found);
  }
  return null;
}

// Site sem RSS: as matérias linkadas na página viram itens (cada uma pelo loadPage).
async function viaLista(listing, { fetchFeed, loadPage }, erros) {
  const res = await fetchFeed(listing);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const links = articleLinks((await res.text()).slice(0, 1_000_000), listing);
  if (!links.length) throw new Error('nenhum link de matéria');
  const items = [];
  for (const link of links) {
    try { items.push(...await loadPage(link)); } catch (e) { erros.push(`${link}: ${motivo(e)}`); }
  }
  return items.length ? { items, via: listing } : null;
}

// Carrega os itens de uma fonte. deps: fetchFeed(url) -> Response, parseFeed(xml) -> itens, loadPage(url) -> [item].
// Retorna { items, via } (via = endereço que funcionou) ou lança com o motivo de cada tentativa.
export async function loadSource(feed, deps) {
  const log = deps.log || console.log;
  const erros = [];
  const rss = await viaRss(feed, deps, erros);
  if (rss) {
    if (rss.via !== feed.url) log(`feed ${feed.url}: usando ${rss.via}`);
    return rss;
  }
  if (feed.listing) {
    const lista = await viaLista(feed.listing, deps, erros).catch((e) => { erros.push(`${feed.listing}: ${motivo(e)}`); return null; });
    if (lista) {
      log(`feed ${feed.url}: sem RSS, usando a lista de ${feed.listing} (${lista.items.length} matéria(s))`);
      return lista;
    }
  }
  throw new Error(erros.join(' | ').slice(0, 800) || 'sem resposta');
}
