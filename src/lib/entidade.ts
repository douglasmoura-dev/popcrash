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

export type Capa = { url: string; alt: string; credito: string | null; licenca: string | null; fonte: string | null };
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

export function montarEntidade(nome: string, slug: string, posts: PostEntidade[]): Entidade {
  const porPost = posts.map((p) => ({ p, bs: blocosDe(p.content) }));
  // Matéria "sobre" a entidade: ficha com o mesmo nome ou a entidade é a primeira tag.
  const sobre = porPost.filter(({ p, bs }) => mesmo(s(fichaDe(bs)?.nome), slug) || mesmo(s(p.tags?.[0]), slug));

  // Tipo: ficha da própria entidade > aparece como pessoa em elenco/direção > como empresa numa ficha de jogo.
  const comFicha = sobre.find(({ bs }) => mesmo(s(fichaDe(bs)?.nome), slug));
  const ficha = comFicha && fichaDe(comFicha.bs);
  const papeis: Obra[] = [];
  const obrasEmpresa: Obra[] = [];
  for (const { bs } of porPost) {
    const f = fichaDe(bs);
    const obra = s(f?.nome);
    for (const b of bs) {
      if (b.component === 'Elenco') for (const x of b.pessoas ?? []) if (mesmo(s(x.nome), slug) && obra) papeis.push({ nome: obra, slug: tagSlug(obra), papel: s(x.papel) });
    }
    if (f?.component === 'FichaTitulo' && obra && (mesmo(s(f.direcao), slug) || mesmo(s(f.criacao), slug)))
      papeis.push({ nome: obra, slug: tagSlug(obra), papel: mesmo(s(f.direcao), slug) ? 'Direção' : 'Criação' });
    if (f?.component === 'FichaJogo' && obra && (mesmo(s(f.desenvolvedora), slug) || mesmo(s(f.publicadora), slug)))
      obrasEmpresa.push({ nome: obra, slug: tagSlug(obra), papel: mesmo(s(f.desenvolvedora), slug) ? 'Desenvolvimento' : 'Publicação' });
  }
  // Franquia: fichas de 2+ obras diferentes cujo nome começa pelo nome da tag (Resident Evil -> Resident Evil 9, Requiem).
  const obrasFranquia = unicos(
    porPost.map(({ bs }) => s(fichaDe(bs)?.nome)).filter((n) => n && tagSlug(n) !== slug && tagSlug(n).startsWith(`${slug}-`)),
    (n) => tagSlug(n),
  ).map((n) => ({ nome: n, slug: tagSlug(n) }));
  const tipo: TipoEntidade = ficha
    ? ficha.component === 'FichaJogo' ? 'jogo' : (({ filme: 'filme', serie: 'serie', anime: 'anime', documentario: 'filme' } as Record<string, TipoEntidade>)[s(ficha.tipo)] ?? 'filme')
    : papeis.length ? 'pessoa' : obrasEmpresa.length ? 'empresa' : obrasFranquia.length >= 2 ? 'franquia'
      : EVENTO.test(nome) && porPost.some(({ bs }) => bs.some((b) => ['Premiacao', 'Calendario', 'AoVivo', 'Contagem'].includes(b.component))) ? 'evento' : 'tema';

  // Ficha completa e a linha curta do topo.
  const fichaItens: Item[] = [];
  const add = (rotulo: string, v: unknown) => {
    const valor = Array.isArray(v) ? v.map(s).filter(Boolean).join(', ') : s(v);
    if (valor) fichaItens.push({ rotulo, valor });
  };
  if (ficha?.component === 'FichaJogo') {
    add('Desenvolvedora', ficha.desenvolvedora); add('Publicadora', ficha.publicadora); add('Gênero', ficha.genero);
    add('Plataformas', ficha.plataformas); add('Lançamento', ficha.lancamento);
  } else if (ficha) {
    add('Tipo', ROTULO_TIPO[tipo]); add('Direção', ficha.direcao); add('Criação', ficha.criacao); add('Gênero', ficha.genero);
    add('Estreia', ficha.estreia); add('Onde ver', ficha.onde || ficha.plataformas); add('Temporadas', ficha.temporadas);
    add('Episódios', ficha.episodios); add('Classificação', ficha.classificacao);
  }
  const linha = ficha
    ? ficha.component === 'FichaJogo'
      ? [s(ficha.desenvolvedora) || s(ficha.publicadora), s(ficha.genero)].filter(Boolean)
      : [ROTULO_TIPO[tipo], s(ficha.direcao) || s(ficha.criacao), s(ficha.genero)].filter(Boolean)
    : tipo === 'tema' ? [] : [ROTULO_TIPO[tipo]];

  const blocosSobre = sobre.flatMap(({ p, bs }) => bs.map((b) => ({ p, b })));
  const notas = unicos(
    blocosSobre.filter(({ b }) => b.component === 'Notas').flatMap(({ p, b }) => (b.itens ?? []).map((i: Bloco) => ({ veiculo: s(i.veiculo), nota: s(String(i.nota ?? '')), post: p.slug }))),
    (n) => tagSlug(n.veiculo),
  ).filter((n) => n.veiculo && n.nota);
  const desempenho = unicos(
    blocosSobre.filter(({ b }) => b.component === 'Numeros').flatMap(({ p, b }) => (b.itens ?? []).map((i: Bloco) => ({ rotulo: s(i.rotulo), valor: s(String(i.valor ?? '')), post: p.slug }))),
    (i) => tagSlug(i.rotulo),
  ).filter((i) => i.valor && VENDAS.test(i.rotulo));

  // Números em destaque (como no card de referência): nota de agregador, vendas e ano de lançamento.
  const numeros: Item[] = [];
  const nota = notas.find((n) => AGREGADOR.test(n.veiculo)) ?? notas[0];
  if (nota) numeros.push({ valor: nota.nota, rotulo: nota.veiculo, post: nota.post });
  if (desempenho[0]) numeros.push(desempenho[0]);
  const lanc = ano(s(ficha?.lancamento) || s(ficha?.estreia));
  if (lanc) numeros.push({ valor: lanc, rotulo: tipo === 'jogo' ? 'Lançamento' : 'Estreia' });
  if (numeros.length < 3) numeros.push({ valor: String(posts.length), rotulo: posts.length === 1 ? 'Matéria' : 'Matérias' });
  if (tipo === 'pessoa' || tipo === 'empresa') {
    const n = unicos(tipo === 'pessoa' ? papeis : obrasEmpresa, (o) => o.slug).length;
    if (n && numeros.length < 3) numeros.push({ valor: String(n), rotulo: n === 1 ? 'Obra' : 'Obras' });
  }

  // Trailers: das matérias sobre a entidade, ou de qualquer matéria quando o título do vídeo cita o nome.
  const nomeSlug = slug;
  const trailers = unicos(
    porPost.flatMap(({ p, bs }) => {
      const dela = sobre.some((x) => x.p.id === p.id);
      return bs.filter((b) => b.component === 'Trailer').flatMap((b) => [b, ...(b.outros ?? [])])
        .filter((v) => dela || tagSlug(s(v.titulo)).includes(nomeSlug))
        .map((v) => ({ videoId: s(v.videoId), titulo: s(v.titulo) || nome, post: p.slug }));
    }),
    (t) => t.videoId,
  ).filter((t) => /^[\w-]{11}$/.test(t.videoId)).slice(0, 6);

  const personagens = unicos(
    blocosSobre.flatMap(({ b }) =>
      b.component === 'Personagens'
        ? (b.itens ?? []).map((i: Bloco) => ({ nome: s(i.nome), descricao: s(i.descricao) }))
        : b.component === 'Elenco'
          ? (b.pessoas ?? []).map((x: Bloco) => ({ nome: s(x.nome), descricao: '', papel: s(x.papel), foto: x.foto?.url ? x.foto : undefined }))
          : [],
    ),
    (x) => tagSlug(x.nome),
  ).filter((x) => x.nome && !mesmo(x.nome, slug)).slice(0, 12);

  // Histórico: cada matéria é um marco (data de publicação); eventos de Cronologia das matérias sobre ela entram junto.
  const historico: Evento[] = [
    ...posts.map((p) => ({ data: dataPt(p.created_at), iso: isoDia(p.created_at), texto: p.title, href: `/posts/${p.slug}` })),
    ...blocosSobre.filter(({ b }) => b.component === 'Cronologia').flatMap(({ b }) =>
      (b.eventos ?? []).map((e: Bloco) => ({ data: s(e.data), iso: s(e.iso) || undefined, texto: s(e.texto) }))),
  ].filter((e) => e.data && e.texto);
  const ordenado = unicos(historico, (e) => `${e.iso || e.data}|${tagSlug(e.texto)}`)
    .sort((a, b) => (b.iso || '').localeCompare(a.iso || ''))
    .slice(0, 20);
  const hoje = new Date().toISOString().slice(0, 10);
  const proximas = unicos(
    blocosSobre.filter(({ b }) => b.component === 'Calendario').flatMap(({ b }) =>
      (b.itens ?? []).map((i: Bloco) => ({ data: s(i.data), iso: s(i.iso) || undefined, texto: s(i.nome) }))),
    (e) => `${e.iso || e.data}|${tagSlug(e.texto)}`,
  ).filter((e) => e.data && e.texto && (!e.iso || e.iso >= hoje)).slice(0, 8);

  const obras = unicos(tipo === 'pessoa' ? papeis : tipo === 'empresa' ? obrasEmpresa : tipo === 'franquia' ? obrasFranquia : [], (o) => o.slug).filter((o) => o.slug && o.slug !== slug);

  // Capa: a da matéria mais recente sobre a entidade; sem ela, a mais recente com capa.
  const capa = sobre.map(({ p }) => capaDe(p)).find(Boolean) ?? posts.map(capaDe).find(Boolean) ?? null;

  const descricao = [
    tipo === 'tema' ? `Tudo sobre ${nome} no PopCrash` : `${nome}: ${[ROTULO_TIPO[tipo].toLowerCase(), ...linha.filter((l) => l !== ROTULO_TIPO[tipo])].join(', ')}`,
    `${posts.length} ${posts.length === 1 ? 'matéria' : 'matérias'}${trailers.length ? `, trailers` : ''}${notas.length ? ', notas da crítica' : ''}${personagens.length ? ', personagens' : ''}.`,
  ].join('. ').replace(/\.\./g, '.');

  return {
    slug, nome, tipo, capa, linha, ficha: fichaItens, fichaPost: comFicha?.p.slug ?? null, numeros: numeros.slice(0, 3), notas, desempenho, trailers,
    personagens, historico: ordenado, proximas, obras, descricao: descricao.slice(0, 160), posts,
  };
}

// JSON-LD do tipo certo (VideoGame, Movie, TVSeries, Person, Organization), só com campos que a página mostra.
export function entidadeLd(e: Entidade, url: string, absUrl: (u: string) => string) {
  const tipo = { jogo: 'VideoGame', filme: 'Movie', serie: 'TVSeries', anime: 'TVSeries', pessoa: 'Person', empresa: 'Organization', franquia: 'CreativeWorkSeries', evento: 'Event', tema: 'Thing' }[e.tipo];
  const f = Object.fromEntries(e.ficha.map((i) => [i.rotulo, i.valor]));
  const ld: Record<string, unknown> = { '@context': 'https://schema.org', '@type': tipo, name: e.nome, url, description: e.descricao };
  if (e.capa) ld.image = absUrl(e.capa.url);
  // Event exige data; sem data conhecida das matérias, fica como Thing para não gerar dado estruturado inválido.
  if (e.tipo === 'evento') {
    const d = e.proximas.find((p) => p.iso)?.iso;
    if (d) ld.startDate = d; else ld['@type'] = 'Thing';
  }
  if (e.tipo === 'jogo') {
    if (f.Desenvolvedora) ld.author = { '@type': 'Organization', name: f.Desenvolvedora };
    if (f.Publicadora) ld.publisher = { '@type': 'Organization', name: f.Publicadora };
    if (f['Gênero']) ld.genre = f['Gênero'];
    if (f.Plataformas) ld.gamePlatform = f.Plataformas.split(', ');
  } else if (e.tipo === 'filme' || e.tipo === 'serie' || e.tipo === 'anime') {
    if (f['Direção']) ld.director = { '@type': 'Person', name: f['Direção'] };
    if (f['Gênero']) ld.genre = f['Gênero'];
  }
  return ld;
}
