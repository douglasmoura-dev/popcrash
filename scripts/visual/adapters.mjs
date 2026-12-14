// Adaptadores de busca do Visual Research Agent (#145). Reaproveitam as buscas que já existem
// (official-art.mjs: lojas e catálogos; Commons; bancos livres) e devolvem candidate() do contrato.
// Toda URL vem da resposta da API da fonte. Nenhum adaptador aceita URL vinda do LLM.
import { officialArt, freeStock, tmdbSearch } from '../official-art.mjs';
import { weakCoverName } from '../cover-filter.mjs';
import { aboutQuery } from '../official-art.mjs';
import { candidate } from './contracts.mjs';

const UA = 'PopCrashBot/1.0 (https://popcrash.com.br)';
const decode = (s = '') => s.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const stripHtml = (s = '') => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

// Fonte pela página de origem (official-art devolve o formato antigo de capa).
const SOURCE_BY_HOST = [
  [/steampowered\.com|steamstatic\.com/, 'steam'], [/epicgames\.com|unrealengine\.com/, 'epic'], [/xbox\.com|microsoft\.com/, 'xbox'], [/nintendo\./, 'nintendo'],
  [/playstation\.com/, 'playstation'], [/themoviedb\.org/, 'tmdb'], [/anilist\.co/, 'anilist'],
  [/openverse|flickr|wikimedia/, 'openverse'], [/pexels\.com/, 'pexels'], [/unsplash\.com/, 'unsplash'],
];
export function sourceOf(oldCover) {
  const where = `${oldCover.cover_source_url || ''} ${oldCover.cover_credit || ''}`.toLowerCase();
  if (/pexels/.test(where)) return 'pexels';
  if (/unsplash/.test(where)) return 'unsplash';
  for (const [re, s] of SOURCE_BY_HOST) if (re.test(where)) return s;
  return null;
}

/** Converte o formato antigo ({cover_url, cover_credit, cover_license, cover_source_url}) em candidate(). */
export function fromOldCover(c, query, source = sourceOf(c)) {
  if (!c) return null;
  return candidate({ url: c.cover_url, source, credit: c.cover_credit, license: c.cover_license, sourcePage: c.cover_source_url || '', query });
}

// Coleta todas as artes que a função antiga testaria (accept devolve false para ela seguir).
async function collect(run) {
  const out = [];
  await run(async (c, generic = false) => { if (!generic) out.push(c); return false; });
  return out;
}

export const official = {
  name: 'official', kind: 'official',
  async search(query, request) {
    const found = await collect((accept) => officialArt(query, request.context.niche, accept));
    return found.map((c) => fromOldCover(c, query)).filter(Boolean);
  },
};

// Commons com licença livre (mesma regra que estava no fill-news).
export function commonsCandidate(p, query) {
  const info = p.imageinfo?.[0];
  const meta = info?.extmetadata || {};
  if (!info?.thumburl || weakCoverName(p.title)) return null;
  const description = stripHtml(decode(meta.ImageDescription?.value || '')).slice(0, 300);
  const about = `${p.title || ''} ${description}`;
  const categories = stripHtml(decode(meta.Categories?.value || '')).replace(/\|/g, ' · ').slice(0, 280);
  if (!aboutQuery(query, about)) return null;
  const author = stripHtml(decode(meta.Artist?.value || '')).slice(0, 120) || 'Autor desconhecido';
  const c = candidate({
    url: info.thumburl, source: 'commons', credit: `${author} / Wikimedia Commons`,
    license: meta.LicenseShortName?.value || meta.License?.value || '', sourcePage: info.descriptionurl, query,
    title: p.title, about, evidence: `${description} ${categories}`.trim(), width: info.thumbwidth, height: info.thumbheight,
  });
  return c?.rights === 'licensed' ? c : null;
}

export const commons = {
  name: 'commons', kind: 'licensed',
  async search(query, request, { fetcher = fetch } = {}) {
    const params = new URLSearchParams({
      action: 'query', format: 'json', generator: 'search', gsrsearch: `${query} filetype:bitmap`, gsrnamespace: '6',
      gsrlimit: '10', prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: String(Math.max(1200, request.minWidth)),
    });
    const res = await fetcher(`https://commons.wikimedia.org/w/api.php?${params}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`commons ${res.status}`);
    const pages = Object.values((await res.json()).query?.pages || {}).sort((a, b) => a.index - b.index);
    return pages.map((p) => commonsCandidate(p, query)).filter(Boolean);
  },
};

export const stock = {
  name: 'stock', kind: 'stock',
  async search(query, request) {
    if (!request.constraints.allowStock) return [];
    const found = await collect((accept) => freeStock(query, request.context.niche, accept, new Set(request.constraints.excludeUrls)));
    return found.map((c) => fromOldCover(c, query)).filter(Boolean);
  },
};

// Retratos de pessoas reais (atores, diretores) pelo TMDB: perfil oficial do catálogo.
export const people = {
  name: 'people', kind: 'official',
  async search(query, request) {
    if (request.entity.kind !== 'person') return [];
    const data = await tmdbSearch('person', query);
    return (data.results || []).filter((p) => p.profile_path).slice(0, 3).map((p) => candidate({
      url: `https://image.tmdb.org/t/p/h632${p.profile_path}`, source: 'tmdb', credit: `${p.name} (divulgação / TMDB)`,
      license: 'material de divulgação', sourcePage: `https://www.themoviedb.org/person/${p.id}`, query, title: p.name, width: 632, height: 948,
    })).filter(Boolean);
  },
};

/** Ordem padrão: pessoas/oficial (divulgação) -> Commons (licença livre) -> bancos livres. */
export const DEFAULT_ADAPTERS = [people, official, commons, stock];
