// Agenda "Próximos lançamentos" da home com o que de fato vem por aí (pedido do Douglas, 21/12), não só o que
// as matérias citaram. Fontes: TMDB (filmes com estreia NO BRASIL nos cinemas; séries com streaming no Brasil),
// lojas oficiais de jogos (Steam, Nintendo; lancamentos-jogos.ts) e AniList (animes; lancamentos-series.ts). Datas das matérias continuam valendo e têm prioridade (link "Na matéria"). Sem IA, sem tabela nova:
// a resposta das APIs fica no cache do fetch (6 h). Sem chave ou API fora do ar, a agenda segue só com as matérias.
import type { ItemAgendaHome } from './home-radar.ts';
import { buscaJogosLojas } from './lancamentos-jogos.ts';
import { buscaAnimes, buscaSeries } from './lancamentos-series.ts';

export type Fonte = { nome: string; url: string };
export type ItemLancamento = Omit<ItemAgendaHome, 'href' | 'materia' | 'niche'> & { href?: string; materia?: string; niche: string | null; fonte?: Fonte };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const dataExtenso = (iso: string) => {
  const [a, m, d] = iso.split('-').map(Number);
  return `${d} de ${MESES[m - 1]} de ${a}`;
};
const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const somaDias = (iso: string, dias: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + dias * 864e5).toISOString().slice(0, 10);

// ---------- TMDB (filmes) ----------
type TmdbFilme = { id?: number; title?: string; popularity?: number; adult?: boolean };
type TmdbDatas = { results?: { iso_3166_1?: string; release_dates?: { type?: number; release_date?: string }[] }[] };

// Data de estreia no Brasil nos cinemas (tipo 3 = cinema; 2 = limitado). Sem data BR, o filme fica de fora:
// a data mundial engana o leitor daqui.
export function estreiaBrasil(datas: unknown): string | null {
  const br = (datas as TmdbDatas)?.results?.find((r) => r.iso_3166_1 === 'BR');
  const dias = (br?.release_dates ?? [])
    .filter((d) => d.type === 3 || d.type === 2)
    .map((d) => String(d.release_date ?? '').slice(0, 10))
    .filter((d) => ISO.test(d))
    .sort();
  return dias[0] ?? null;
}

export function candidatosTmdb(json: unknown, limite = 12): { id: number; nome: string }[] {
  const lista = (json as { results?: TmdbFilme[] })?.results;
  if (!Array.isArray(lista)) return [];
  return lista
    .filter((f) => typeof f.id === 'number' && typeof f.title === 'string' && !f.adult)
    .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0))
    .slice(0, limite)
    .map((f) => ({ id: f.id!, nome: f.title!.trim() }));
}

export const filmeTmdb = (c: { id: number; nome: string }, iso: string): ItemLancamento => ({
  nome: c.nome,
  data: dataExtenso(iso),
  iso,
  onde: ['Cinemas'],
  niche: 'filmes',
  fonte: { nome: 'TMDB', url: `https://www.themoviedb.org/movie/${c.id}` },
});

// ---------- Junta ----------
// Matérias primeiro (mesmo título = vale a matéria, que traz o contexto). De cada fonte externa entram os
// primeiros da lista (já vêm por relevância: popularidade no TMDB, presença em várias lojas); no fim, ordem de data.
// Garante variedade: no máximo `porFonte` itens de cada fonte externa, para filme não engolir jogo e vice-versa.
export function juntaAgenda(daMateria: ItemAgendaHome[], externos: ItemLancamento[][], { hoje, limite = 8, porFonte = 2 } = {} as { hoje: string; limite?: number; porFonte?: number }): ItemLancamento[] {
  const vistos = new Set(daMateria.map((i) => norm(i.nome)));
  const extras: ItemLancamento[] = [];
  for (const lista of externos) {
    let n = 0;
    for (const i of lista) {
      const k = norm(i.nome);
      if (!k || vistos.has(k) || i.iso < hoje || n >= porFonte) continue;
      vistos.add(k);
      extras.push(i);
      n++;
    }
  }
  return [...daMateria, ...extras]
    .sort((a, b) => a.iso.localeCompare(b.iso) || a.nome.localeCompare(b.nome))
    .slice(0, limite);
}

// ---------- Abas por categoria ----------
export type AbaAgenda = { rotulo: string; itens: ItemLancamento[] };
// `externos` na ordem de lancamentosExternos: [filmes, séries, jogos, animes]. Matéria entra na aba da editoria
// (Filmes & Séries vai em Filmes). Aba sem item some; com só "Todos", não há abas.
export function abasAgenda(daMateria: ItemAgendaHome[], externos: ItemLancamento[][], { hoje, porAba = 6 }: { hoje: string; porAba?: number }): AbaAgenda[] {
  const [filmes = [], series = [], jogos = [], animes = []] = externos;
  const da = (niche: string) => daMateria.filter((i) => i.niche === niche);
  const cat = (m: ItemAgendaHome[], l: ItemLancamento[]) => juntaAgenda(m, [l], { hoje, limite: porAba, porFonte: porAba });
  const abas: AbaAgenda[] = [
    { rotulo: 'Todos', itens: juntaAgenda(daMateria, externos, { hoje }) },
    { rotulo: 'Jogos', itens: cat(da('games'), jogos) },
    { rotulo: 'Filmes', itens: cat(da('filmes'), filmes) },
    { rotulo: 'Séries', itens: cat([], series) },
    { rotulo: 'Animes', itens: cat(da('animes'), animes) },
  ];
  return abas.filter((a) => a.itens.length > 0);
}

// ---------- Busca (servidor) ----------
const SEIS_HORAS = 6 * 3600;
type Get = (url: string, init?: RequestInit) => Promise<unknown>;
const getJson: Get = async (url, init) => {
  const r = await fetch(url, { ...init, next: { revalidate: SEIS_HORAS }, signal: AbortSignal.timeout(5000) } as RequestInit);
  if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}`);
  return r.json();
};

// TMDB_API_KEY pode ser a chave v3 (query) ou o token v4 (Bearer, começa com "eyJ").
export async function buscaFilmes(hoje: string, { chave = process.env.TMDB_READ_TOKEN || process.env.TMDB_API_KEY, dias = 90, get = getJson } = {}): Promise<ItemLancamento[]> {
  if (!chave) return [];
  const bearer = chave.startsWith('eyJ');
  const auth = bearer ? { headers: { Authorization: `Bearer ${chave}` } } : undefined;
  const comChave = (p: URLSearchParams) => (bearer ? p : (p.set('api_key', chave), p));
  const fim = somaDias(hoje, dias);
  const q = comChave(new URLSearchParams({
    region: 'BR', language: 'pt-BR', with_release_type: '2|3', 'release_date.gte': hoje, 'release_date.lte': fim, sort_by: 'popularity.desc', include_adult: 'false',
  }));
  const candidatos = candidatosTmdb(await get(`https://api.themoviedb.org/3/discover/movie?${q}`, auth));
  const datas = await Promise.all(candidatos.map((c) =>
    get(`https://api.themoviedb.org/3/movie/${c.id}/release_dates?${comChave(new URLSearchParams())}`, auth).then(estreiaBrasil, () => null)));
  return candidatos
    .map((c, k) => (datas[k] && datas[k]! >= hoje && datas[k]! <= fim ? filmeTmdb(c, datas[k]!) : null))
    .filter((x): x is ItemLancamento => x !== null);
}

// Uma fonte fora do ar não derruba a outra nem a home.
// `hoje` vem do relógio do servidor (hojeBrasilia), nunca do visitante; mesmo assim só aceita aaaa-mm-dd.
export async function lancamentosExternos(hoje: string): Promise<ItemLancamento[][]> {
  if (!ISO.test(hoje)) return [];
  const tenta = (p: Promise<ItemLancamento[]>, nome: string) => p.catch((e) => (console.error(`[lancamentos] ${nome}`, e), []));
  const fim = somaDias(hoje, 90);
  const chave = process.env.TMDB_READ_TOKEN || process.env.TMDB_API_KEY;
  return Promise.all([
    tenta(buscaFilmes(hoje), 'tmdb-filmes'),
    tenta(buscaSeries(hoje, fim, { chave, get: getJson }), 'tmdb-series'),
    tenta(buscaJogosLojas(hoje, fim, 90, getJson), 'lojas'),
    tenta(buscaAnimes(hoje, fim, getJson), 'anilist'),
  ]);
}
