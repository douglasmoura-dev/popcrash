// Central da entidade (/tema/<slug>): jogo, filme/série, pessoa ou empresa montada só com o que as matérias já têm.
// Nada é buscado fora nem inventado: ficha, notas, trailers e personagens saem dos blocos A2UI das matérias
// (já validados contra a fonte na geração) e as datas saem das próprias matérias.
// Dado de bloco só entra quando a matéria é SOBRE a entidade (ficha com o mesmo nome ou primeira tag),
// para não atribuir a nota ou o elenco de outra obra citada de passagem.
import { splitContent, leaves } from '../../scripts/a2ui.mjs';
import { tagSlug } from './tags.ts';

type Bloco = Record<string, any>;
export type PostEntidade = {
  id: number;
  title: string;
  slug: string;
  excerpt?: string | null;
  cover_url?: string | null;
  cover_credit?: string | null;
  cover_license?: string | null;
  cover_source_url?: string | null;
  niche?: string | null;
  created_at: string | Date;
  tags?: string[] | null;
  content?: string | null;
};

export type TipoEntidade = 'jogo' | 'filme' | 'serie' | 'anime' | 'pessoa' | 'empresa' | 'franquia' | 'evento' | 'tema';
export const ROTULO_TIPO: Record<TipoEntidade, string> = {
  jogo: 'Jogo', filme: 'Filme', serie: 'Série', anime: 'Anime', pessoa: 'Pessoa', empresa: 'Empresa', franquia: 'Franquia', evento: 'Evento', tema: 'Tema',
};

// Identidade: "GTA 6", "GTA VI" e "Grand Theft Auto VI" são a mesma obra (sigla + número, romano ou não).
const ROMANOS: Record<string, string> = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10', xi: '11', xii: '12' };
const partes = (nome: string) => tagSlug(nome).split('-').filter(Boolean).map((w) => ROMANOS[w] ?? w);
const sigla = (ws: string[]) => ws.map((w) => (/^\d+$/.test(w) ? w : w[0])).join('');
export function mesmaObra(a: string, b: string): boolean {
  const x = partes(a);
  const y = partes(b);
  if (!x.length || !y.length) return false;
  if (x.join('-') === y.join('-')) return true;
  // Sigla só vale com 2+ letras e com o mesmo número no fim (GTA 6 = Grand Theft Auto VI; GTA 5 não).
  const curta = x.length <= y.length ? x : y;
  const longa = curta === x ? y : x;
  const compacta = curta.join('');
  return compacta.replace(/\d+$/, '').length >= 2 && longa.length > curta.length && sigla(longa) === compacta;
}

// Nome canônico da entidade: quando as matérias em que a tag é o assunto principal têm uma ficha com outro nome
// que é a mesma obra (sigla, número romano), a página certa é a desse nome. A página da sigla redireciona (sem duplicata).
export function nomeCanonico(nome: string, posts: PostEntidade[]): string | null {
  const slug = tagSlug(nome);
  for (const p of posts) {
    const f = fichaDe(blocosDe(p.content));
    const outro = s(f?.nome);
    if (outro && tagSlug(outro) !== slug && mesmaObra(nome, outro) && (p.tags ?? []).some((t) => tagSlug(t) === tagSlug(outro))) return outro;
  }
  return null;
}
const EVENTO = /\b(awards?|game awards|festival|fest|summer game fest|gamescom|brasil game show|bgs|ccxp|expo|e3|showcase|direct|state of play|oscar|emmy|globo de ouro|anime expo|comic-?con|tga)\b/i;

export type Capa = { url: string; alt: string; credito: string | null; licenca: string | null; fonte: string | null; retrato?: boolean };
export type Item = { rotulo: string; valor: string; post?: string };
export type Trailer = { videoId: string; titulo: string; post: string };
export type Personagem = { nome: string; descricao: string; papel?: string; foto?: { url: string; credito?: string; pagina?: string } };
export type Evento = { data: string; iso?: string; texto: string; href?: string };
export type Obra = { nome: string; slug: string; papel?: string };
export type Nota = { veiculo: string; nota: string; post: string };

export type Entidade = {
  slug: string;
  nome: string;
  tipo: TipoEntidade;
  capa: Capa | null;
  linha: string[]; // "Rockstar Games · Ação e aventura"
  ficha: Item[];
  fichaPost: string | null; // matéria de onde saiu a ficha (proveniência)
  numeros: Item[]; // até 3 em destaque
  notas: Nota[];
  desempenho: Item[];
  trailers: Trailer[];
  personagens: Personagem[];
  historico: Evento[];
  proximas: Evento[];
  obras: Obra[];
  descricao: string;
  posts: PostEntidade[];
};

const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const blocosDe = (content?: string | null): Bloco[] => leaves(splitContent(content || '').blocks) as Bloco[];
const mesmo = (a: string, slug: string) => !!a && tagSlug(a) === slug;
const ano = (t: string) => t.match(/\b(19|20)\d{2}\b/)?.[0] ?? '';
const fichaDe = (bs: Bloco[]) => bs.find((b) => b.component === 'FichaJogo' || b.component === 'FichaTitulo');
const capaDe = (p: PostEntidade): Capa | null =>
  p.cover_url ? { url: p.cover_url, alt: p.title, credito: p.cover_credit ?? null, licenca: p.cover_license ?? null, fonte: p.cover_source_url ?? null } : null;
const dataPt = (d: string | Date) => {
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? '' : t.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'America/Sao_Paulo' });
};
const isoDia = (d: string | Date) => {
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? '' : t.toISOString().slice(0, 10);
};
// Primeiro de cada chave, na ordem (posts vêm do mais novo para o mais velho: vale o dado mais recente).
function unicos<T>(xs: T[], chave: (x: T) => string): T[] {
  const visto = new Set<string>();
  return xs.filter((x) => {
    const k = chave(x);
    if (!k || visto.has(k)) return false;
    visto.add(k);
    return true;
  });
}

const VENDAS = /vend|c[oó]pias|unidades|jogadores|bilheteria|arrecad|receita|downloads|assinantes|audi[eê]ncia|visualiza/i;
const AGREGADOR = /metacritic|opencritic|rotten|imdb|myanimelist/i;
const BLOCOS_EVENTO = new Set(['Premiacao', 'Calendario', 'AoVivo', 'Contagem']);
const TIPO_TITULO: Record<string, TipoEntidade> = { filme: 'filme', serie: 'serie', anime: 'anime', documentario: 'filme' };
const MAX = { trailers: 6, personagens: 12, historico: 20, proximas: 8, descricao: 160, numeros: 3 };

type PorPost = { p: PostEntidade; bs: Bloco[] };
type BlocoDe = { p: PostEntidade; b: Bloco };
const nomeFicha = (bs: Bloco[]) => s(fichaDe(bs)?.nome);
const chaveEvento = (e: Evento) => `${e.iso || e.data}|${tagSlug(e.texto)}`;
const obra = (nome: string, papel: string): Obra => ({ nome, slug: tagSlug(nome), papel });
const doTipo = (bs: BlocoDe[], component: string) => bs.filter(({ b }) => b.component === component);

// Onde a entidade aparece como pessoa (elenco, direção, criação) numa obra.
function papeisEm({ bs }: PorPost, slug: string): Obra[] {
  const f = fichaDe(bs);
  const nome = s(f?.nome);
  if (!nome) return [];
  const elenco = bs.filter((b) => b.component === 'Elenco').flatMap((b) => b.pessoas ?? [])
    .filter((x: Bloco) => mesmo(s(x.nome), slug)).map((x: Bloco) => obra(nome, s(x.papel)));
  if (f?.component !== 'FichaTitulo') return elenco;
  if (mesmo(s(f.direcao), slug)) return [...elenco, obra(nome, 'Direção')];
  if (mesmo(s(f.criacao), slug)) return [...elenco, obra(nome, 'Criação')];
  return elenco;
}

// Jogos em que a entidade é desenvolvedora ou publicadora.
function obrasDaEmpresa({ bs }: PorPost, slug: string): Obra[] {
  const f = fichaDe(bs);
  const nome = s(f?.nome);
  if (!nome || f?.component !== 'FichaJogo') return [];
  if (mesmo(s(f.desenvolvedora), slug)) return [obra(nome, 'Desenvolvimento')];
  if (mesmo(s(f.publicadora), slug)) return [obra(nome, 'Publicação')];
  return [];
}

// Franquia: fichas de obras diferentes cujo nome começa pelo nome da tag (Resident Evil -> Resident Evil 9, Requiem).
function obrasDaFranquia(porPost: PorPost[], slug: string): Obra[] {
  const nomes = porPost.map(({ bs }) => nomeFicha(bs)).filter((n) => n && tagSlug(n).startsWith(`${slug}-`));
  return unicos(nomes, tagSlug).map((n) => ({ nome: n, slug: tagSlug(n) }));
}

function tipoDaFicha(ficha: Bloco): TipoEntidade {
  if (ficha.component === 'FichaJogo') return 'jogo';
  return TIPO_TITULO[s(ficha.tipo)] ?? 'filme';
}

// Tipo: ficha da própria entidade > pessoa em elenco/direção > empresa numa ficha de jogo > franquia > evento > tema.
function tipoDe(nome: string, ficha: Bloco | undefined, rel: Relacoes, porPost: PorPost[]): TipoEntidade {
  if (ficha) return tipoDaFicha(ficha);
  if (rel.papeis.length) return 'pessoa';
  if (rel.empresa.length) return 'empresa';
  if (rel.franquia.length >= 2) return 'franquia';
  const temBlocoDeEvento = porPost.some(({ bs }) => bs.some((b) => BLOCOS_EVENTO.has(b.component)));
  return EVENTO.test(nome) && temBlocoDeEvento ? 'evento' : 'tema';
}

type Relacoes = { papeis: Obra[]; empresa: Obra[]; franquia: Obra[] };
function relacoesDe(porPost: PorPost[], slug: string): Relacoes {
  return {
    papeis: porPost.flatMap((x) => papeisEm(x, slug)),
    empresa: porPost.flatMap((x) => obrasDaEmpresa(x, slug)),
    franquia: obrasDaFranquia(porPost, slug),
  };
}

const juntar = (v: unknown) => (Array.isArray(v) ? v.map(s).filter(Boolean).join(', ') : s(v));
const CAMPOS_JOGO: [string, string][] = [['Desenvolvedora', 'desenvolvedora'], ['Publicadora', 'publicadora'], ['Gênero', 'genero'], ['Plataformas', 'plataformas'], ['Lançamento', 'lancamento']];
const CAMPOS_TITULO: [string, string][] = [['Direção', 'direcao'], ['Criação', 'criacao'], ['Gênero', 'genero'], ['Estreia', 'estreia'], ['Onde ver', 'onde'], ['Plataformas', 'plataformas'], ['Temporadas', 'temporadas'], ['Episódios', 'episodios'], ['Classificação', 'classificacao']];

function fichaItens(ficha: Bloco | undefined, tipo: TipoEntidade): Item[] {
  if (!ficha) return [];
  const jogo = ficha.component === 'FichaJogo';
  const campos = jogo ? CAMPOS_JOGO : CAMPOS_TITULO;
  const itens = campos.map(([rotulo, k]) => ({ rotulo, valor: juntar(ficha[k]) })).filter((i) => i.valor);
  return jogo ? itens : [{ rotulo: 'Tipo', valor: ROTULO_TIPO[tipo] }, ...itens];
}

function linhaDe(ficha: Bloco | undefined, tipo: TipoEntidade): string[] {
  if (!ficha) return tipo === 'tema' ? [] : [ROTULO_TIPO[tipo]];
  if (ficha.component === 'FichaJogo') return [s(ficha.desenvolvedora) || s(ficha.publicadora), s(ficha.genero)].filter(Boolean);
  return [ROTULO_TIPO[tipo], s(ficha.direcao) || s(ficha.criacao), s(ficha.genero)].filter(Boolean);
}

function notasDe(blocos: BlocoDe[]): Nota[] {
  const todas = doTipo(blocos, 'Notas').flatMap(({ p, b }) =>
    (b.itens ?? []).map((i: Bloco) => ({ veiculo: s(i.veiculo), nota: s(String(i.nota ?? '')), post: p.slug })));
  return unicos(todas, (n: Nota) => tagSlug(n.veiculo)).filter((n) => n.veiculo && n.nota);
}

function desempenhoDe(blocos: BlocoDe[]): Item[] {
  const todos = doTipo(blocos, 'Numeros').flatMap(({ p, b }) =>
    (b.itens ?? []).map((i: Bloco) => ({ rotulo: s(i.rotulo), valor: s(String(i.valor ?? '')), post: p.slug })));
  return unicos(todos, (i: Item) => tagSlug(i.rotulo)).filter((i) => i.valor && VENDAS.test(i.rotulo));
}

// Números em destaque (como no card de referência): nota de agregador, vendas e ano de lançamento;
// completa com contagens reais (matérias, obras) quando falta dado.
function numerosDe(x: { notas: Nota[]; desempenho: Item[]; ficha?: Bloco; tipo: TipoEntidade; total: number; obras: number }): Item[] {
  const nota = x.notas.find((n) => AGREGADOR.test(n.veiculo)) ?? x.notas[0];
  const lanc = ano(s(x.ficha?.lancamento) || s(x.ficha?.estreia));
  const itens: (Item | null)[] = [
    nota ? { valor: nota.nota, rotulo: nota.veiculo, post: nota.post } : null,
    x.desempenho[0] ?? null,
    lanc ? { valor: lanc, rotulo: x.tipo === 'jogo' ? 'Lançamento' : 'Estreia' } : null,
    { valor: String(x.total), rotulo: x.total === 1 ? 'Matéria' : 'Matérias' },
    x.obras ? { valor: String(x.obras), rotulo: x.obras === 1 ? 'Obra' : 'Obras' } : null,
  ];
  return itens.filter((i): i is Item => !!i).slice(0, MAX.numeros);
}

// Trailers: das matérias sobre a entidade, ou de qualquer matéria quando o título do vídeo cita o nome.
function trailersDe(porPost: PorPost[], sobre: Set<number>, nome: string, slug: string): Trailer[] {
  const todos = porPost.flatMap(({ p, bs }) => bs.filter((b) => b.component === 'Trailer')
    .flatMap((b) => [b, ...(b.outros ?? [])])
    .filter((v) => sobre.has(p.id) || tagSlug(s(v.titulo)).includes(slug))
    .map((v) => ({ videoId: s(v.videoId), titulo: s(v.titulo) || nome, post: p.slug })));
  return unicos(todos, (t: Trailer) => t.videoId).filter((t) => /^[\w-]{11}$/.test(t.videoId)).slice(0, MAX.trailers);
}

function pessoaDoBloco(b: Bloco): Personagem[] {
  if (b.component === 'Personagens') return (b.itens ?? []).map((i: Bloco) => ({ nome: s(i.nome), descricao: s(i.descricao) }));
  if (b.component !== 'Elenco') return [];
  return (b.pessoas ?? []).map((x: Bloco) => ({ nome: s(x.nome), descricao: '', papel: s(x.papel), foto: x.foto?.url ? x.foto : undefined }));
}

function personagensDe(blocos: BlocoDe[], slug: string): Personagem[] {
  return unicos(blocos.flatMap(({ b }) => pessoaDoBloco(b)), (x: Personagem) => tagSlug(x.nome))
    .filter((x) => x.nome && !mesmo(x.nome, slug)).slice(0, MAX.personagens);
}

// Histórico: cada matéria é um marco (data de publicação); eventos de Cronologia das matérias sobre ela entram junto.
function historicoDe(posts: PostEntidade[], blocos: BlocoDe[]): Evento[] {
  const marcos: Evento[] = posts.map((p) => ({ data: dataPt(p.created_at), iso: isoDia(p.created_at), texto: p.title, href: `/posts/${p.slug}` }));
  const cronologia: Evento[] = doTipo(blocos, 'Cronologia').flatMap(({ b }) =>
    (b.eventos ?? []).map((e: Bloco) => ({ data: s(e.data), iso: s(e.iso) || undefined, texto: s(e.texto) })));
  return unicos([...marcos, ...cronologia].filter((e) => e.data && e.texto), chaveEvento)
    .sort((a, b) => (b.iso || '').localeCompare(a.iso || ''))
    .slice(0, MAX.historico);
}

function proximasDe(blocos: BlocoDe[], hoje = new Date().toISOString().slice(0, 10)): Evento[] {
  const datas: Evento[] = doTipo(blocos, 'Calendario').flatMap(({ b }) =>
    (b.itens ?? []).map((i: Bloco) => ({ data: s(i.data), iso: s(i.iso) || undefined, texto: s(i.nome) })));
  return unicos(datas, chaveEvento).filter((e) => e.data && e.texto && (!e.iso || e.iso >= hoje)).slice(0, MAX.proximas);
}

function obrasDoTipo(tipo: TipoEntidade, rel: Relacoes, slug: string): Obra[] {
  const fonte = { pessoa: rel.papeis, empresa: rel.empresa, franquia: rel.franquia } as Partial<Record<TipoEntidade, Obra[]>>;
  return unicos(fonte[tipo] ?? [], (o: Obra) => o.slug).filter((o) => o.slug !== slug);
}

function descricaoDe(e: { nome: string; tipo: TipoEntidade; linha: string[]; total: number; trailers: number; notas: number; personagens: number }): string {
  const rotulo = ROTULO_TIPO[e.tipo];
  const abre = e.tipo === 'tema' ? `Tudo sobre ${e.nome} no PopCrash` : `${e.nome}: ${[rotulo.toLowerCase(), ...e.linha.filter((l) => l !== rotulo)].join(', ')}`;
  const extras = [e.trailers && 'trailers', e.notas && 'notas da crítica', e.personagens && 'personagens'].filter(Boolean);
  const conta = [`${e.total} ${e.total === 1 ? 'matéria' : 'matérias'}`, ...extras].join(', ');
  return `${abre}. ${conta}.`.slice(0, MAX.descricao);
}

// Foto de pessoa: a do próprio elenco (TMDB/Commons, já com crédito). TMDB vem em w185; no topo usa h632.
const TMDB_PERFIL = /^(https:\/\/image\.tmdb\.org\/t\/p\/)w185\//;
function fotoDaPessoa(nome: string, slug: string, porPost: PorPost[]): Capa | null {
  const x = porPost.flatMap(({ bs }) => bs.filter((b) => b.component === 'Elenco').flatMap((b) => b.pessoas ?? []))
    .find((x: Bloco) => mesmo(s(x.nome), slug) && s(x.foto?.url));
  if (!x) return null;
  const f = x.foto as Bloco;
  return { url: s(f.url).replace(TMDB_PERFIL, '$1h632/'), alt: nome, credito: s(f.credito) || null, licenca: s(f.licenca) || null, fonte: s(f.pagina) || null, retrato: true };
}

// Capa do topo: só imagem da própria entidade. Pessoa: foto dela (elenco); outros: capa de matéria sobre ela.
// Nunca a capa de uma matéria que só cita a entidade (ex.: Lady Gaga com a capa de The Witcher 4).
function capaDaEntidade(tipo: TipoEntidade, nome: string, slug: string, porPost: PorPost[], sobre: PorPost[]): Capa | null {
  if (tipo === 'pessoa') return fotoDaPessoa(nome, slug, porPost);
  return sobre.map(({ p }) => capaDe(p)).find(Boolean) ?? null;
}

export function montarEntidade(nome: string, slug: string, posts: PostEntidade[]): Entidade {
  const porPost: PorPost[] = posts.map((p) => ({ p, bs: blocosDe(p.content) }));
  // Matéria "sobre" a entidade: ficha com o mesmo nome ou a entidade é a primeira tag.
  const sobre = porPost.filter(({ p, bs }) => mesmo(nomeFicha(bs), slug) || mesmo(s(p.tags?.[0]), slug));
  const comFicha = sobre.find(({ bs }) => mesmo(nomeFicha(bs), slug));
  const ficha = comFicha && fichaDe(comFicha.bs);
  const rel = relacoesDe(porPost, slug);
  const tipo = tipoDe(nome, ficha, rel, porPost);
  const blocosSobre: BlocoDe[] = sobre.flatMap(({ p, bs }) => bs.map((b) => ({ p, b })));
  const notas = notasDe(blocosSobre);
  const desempenho = desempenhoDe(blocosSobre);
  const obras = obrasDoTipo(tipo, rel, slug);
  const trailers = trailersDe(porPost, new Set(sobre.map(({ p }) => p.id)), nome, slug);
  const personagens = personagensDe(blocosSobre, slug);
  const linha = linhaDe(ficha, tipo);
  const capa = capaDaEntidade(tipo, nome, slug, porPost, sobre);
  return {
    slug, nome, tipo, capa, linha, notas, desempenho, trailers, personagens, obras, posts,
    ficha: fichaItens(ficha, tipo),
    fichaPost: comFicha?.p.slug ?? null,
    numeros: numerosDe({ notas, desempenho, ficha, tipo, total: posts.length, obras: obras.length }),
    historico: historicoDe(posts, blocosSobre),
    proximas: proximasDe(blocosSobre),
    descricao: descricaoDe({ nome, tipo, linha, total: posts.length, trailers: trailers.length, notas: notas.length, personagens: personagens.length }),
  };
}

// JSON-LD do tipo certo (VideoGame, Movie, TVSeries, Person, Organization...), só com campos que a página mostra.
const LD_TIPO: Record<TipoEntidade, string> = { jogo: 'VideoGame', filme: 'Movie', serie: 'TVSeries', anime: 'TVSeries', pessoa: 'Person', empresa: 'Organization', franquia: 'CreativeWorkSeries', evento: 'Event', tema: 'Thing' };
const org = (name?: string) => (name ? { '@type': 'Organization', name } : undefined);

function camposLd(e: Entidade): Record<string, unknown> {
  const f: Record<string, string | undefined> = Object.fromEntries(e.ficha.map((i) => [i.rotulo, i.valor]));
  if (e.tipo === 'jogo') return { author: org(f.Desenvolvedora), publisher: org(f.Publicadora), genre: f['Gênero'], gamePlatform: f.Plataformas?.split(', ') };
  if (['filme', 'serie', 'anime'].includes(e.tipo)) return { director: f['Direção'] ? { '@type': 'Person', name: f['Direção'] } : undefined, genre: f['Gênero'] };
  // Event exige data; sem data conhecida das matérias, fica como Thing para não gerar dado estruturado inválido.
  if (e.tipo === 'evento') {
    const d = e.proximas.find((p) => p.iso)?.iso;
    return d ? { startDate: d } : { '@type': 'Thing' };
  }
  return {};
}

export function entidadeLd(e: Entidade, url: string, absUrl: (u: string) => string) {
  const base: Record<string, unknown> = { '@context': 'https://schema.org', '@type': LD_TIPO[e.tipo], name: e.nome, url, description: e.descricao, image: e.capa ? absUrl(e.capa.url) : undefined };
  const ld = { ...base, ...camposLd(e) };
  return Object.fromEntries(Object.entries(ld).filter(([, v]) => v !== undefined));
}
