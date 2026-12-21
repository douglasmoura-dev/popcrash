// Séries (estreia ou nova temporada, pelo TMDB, só com streaming no Brasil) e animes (AniList, sem chave)
// para a agenda "Próximos lançamentos" da home. Só data completa; nada de IA.
import { dataExtenso, type ItemLancamento } from './lancamentos.ts';

type Get = (url: string, init?: RequestInit) => Promise<unknown>;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const dentro = (iso: string | null | undefined, hoje: string, fim: string): iso is string =>
  !!iso && ISO.test(iso) && iso >= hoje && iso <= fim;

// ---------- Séries (TMDB) ----------
type TvDetalhe = {
  id?: number; name?: string; first_air_date?: string;
  next_episode_to_air?: { air_date?: string; season_number?: number; episode_number?: number } | null;
  networks?: { name?: string }[];
  'watch/providers'?: { results?: { BR?: { flatrate?: { provider_name?: string }[] } } };
};
// Só estreia da série ou 1º episódio de temporada nova (episódio avulso não é "lançamento").
export function serieTmdb(json: unknown, { hoje, fim }: { hoje: string; fim: string }): ItemLancamento | null {
  const s = json as TvDetalhe;
  const prox = s?.next_episode_to_air;
  if (typeof s?.id !== 'number' || typeof s.name !== 'string' || !prox || prox.episode_number !== 1 || !dentro(prox.air_date, hoje, fim)) return null;
  const temporada = prox.season_number ?? 1;
  // Onde ver NO BRASIL (assinatura), não o canal de origem (ex.: ABC). Sem streaming no Brasil, fica de fora.
  const br = s['watch/providers']?.results?.BR?.flatrate ?? [];
  const onde = [...new Set(br.map((p) => p.provider_name?.trim() ?? '').filter(Boolean))].slice(0, 2);
  if (!onde.length) return null;
  return {
    nome: temporada > 1 ? `${s.name.trim()}: ${temporada}ª temporada` : s.name.trim(),
    data: dataExtenso(prox.air_date!),
    iso: prox.air_date!,
    onde,
    niche: 'series',
    fonte: { nome: 'TMDB', url: `https://www.themoviedb.org/tv/${s.id}` },
  };
}

export async function buscaSeries(hoje: string, fim: string, { chave, get }: { chave?: string; get: Get }): Promise<ItemLancamento[]> {
  if (!chave) return [];
  const bearer = chave.startsWith('eyJ');
  const auth = bearer ? { headers: { Authorization: `Bearer ${chave}` } } : undefined;
  const comChave = (p: URLSearchParams) => (bearer ? p : (p.set('api_key', chave), p));
  // Séries com episódio no período, disponíveis por assinatura no Brasil, mais populares primeiro.
  const q = comChave(new URLSearchParams({
    language: 'pt-BR', watch_region: 'BR', with_watch_monetization_types: 'flatrate', 'air_date.gte': hoje, 'air_date.lte': fim,
    sort_by: 'popularity.desc', without_genres: '10763|10764|10767', // sem jornal, reality e talk show
  }));
  const lista = (await get(`https://api.themoviedb.org/3/discover/tv?${q}`, auth) as { results?: { id?: number }[] })?.results;
  const ids = (Array.isArray(lista) ? lista : []).map((r) => r.id).filter((id): id is number => typeof id === 'number').slice(0, 15);
  const det = await Promise.all(ids.map((id) => get(`https://api.themoviedb.org/3/tv/${id}?${comChave(new URLSearchParams({ language: 'pt-BR', append_to_response: 'watch/providers' }))}`, auth).catch(() => null)));
  return det.map((d) => serieTmdb(d, { hoje, fim })).filter((x): x is ItemLancamento => x !== null);
}

// ---------- Animes (AniList) ----------
export const ANILIST_QUERY = 'query($inicio:FuzzyDateInt,$fim:FuzzyDateInt){Page(perPage:25){media(type:ANIME,status:NOT_YET_RELEASED,isAdult:false,sort:POPULARITY_DESC,startDate_greater:$inicio,startDate_lesser:$fim){id siteUrl format title{romaji english} startDate{year month day}}}}';
type AniMedia = { id?: number; siteUrl?: string; format?: string; title?: { romaji?: string; english?: string }; startDate?: { year?: number; month?: number; day?: number } };
const FORMATO: Record<string, string | undefined> = { TV: 'Anime (TV)', TV_SHORT: 'Anime (TV)', MOVIE: 'Anime (filme)', ONA: 'Anime (streaming)', OVA: 'Anime (OVA)' };

// Valida a resposta da AniList antes de usar: data só com ano/mês/dia inteiros e válidos, id inteiro, título texto.
const inteiro = (n: unknown, min: number, max: number): n is number => Number.isInteger(n) && (n as number) >= min && (n as number) <= max;
export function dataAnilist(d: unknown): string | null {
  const { year, month, day } = (d ?? {}) as Record<string, unknown>;
  if (!inteiro(year, 2000, 2100) || !inteiro(month, 1, 12) || !inteiro(day, 1, 31)) return null;
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return new Date(`${iso}T12:00:00Z`).toISOString().slice(0, 10) === iso ? iso : null; // 31/02 não passa
}
const tituloAnilist = (t: unknown) => {
  const { english, romaji } = (t ?? {}) as Record<string, unknown>;
  const v = typeof english === 'string' && english.trim() ? english : typeof romaji === 'string' ? romaji : '';
  const nome = v.trim();
  return nome.length > 60 ? `${nome.slice(0, 57).replace(/\s+\S*$/, '')}…` : nome; // título de arco enorme quebra o card
};
function animeAnilist(m: AniMedia, hoje: string, fim: string): ItemLancamento | null {
  const iso = dataAnilist(m?.startDate);
  const nome = tituloAnilist(m?.title);
  if (!nome || !inteiro(m?.id, 1, Number.MAX_SAFE_INTEGER) || !dentro(iso, hoje, fim)) return null;
  return {
    nome, data: dataExtenso(iso), iso, onde: [FORMATO[String(m.format)] ?? 'Anime'], niche: 'animes',
    fonte: { nome: 'AniList', url: `https://anilist.co/anime/${m.id}` },
  };
}
export function animesAnilist(json: unknown, { hoje, fim }: { hoje: string; fim: string }): ItemLancamento[] {
  const media = (json as { data?: { Page?: { media?: AniMedia[] } } })?.data?.Page?.media;
  return (Array.isArray(media) ? media : []).map((m) => animeAnilist(m, hoje, fim)).filter((x): x is ItemLancamento => x !== null);
}

export async function buscaAnimes(hoje: string, fim: string, get: Get): Promise<ItemLancamento[]> {
  const num = (iso: string) => Number(iso.replaceAll('-', ''));
  const json = await get('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    // startDate_greater é exclusivo: ontem, para hoje entrar.
    body: JSON.stringify({ query: ANILIST_QUERY, variables: { inicio: num(hoje) - 1, fim: num(fim) + 1 } }),
  });
  return animesAnilist(json, { hoje, fim });
}
