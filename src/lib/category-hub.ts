// Hubs de categoria (#269): módulos por nicho montados só com o que já está gravado nos blocos A2UI das matérias.
// Nada é gerado por IA na visita: o servidor lê as superfícies publicadas, agrupa por tipo de dado e só mostra o
// módulo que tem itens de verdade (nunca preenche com exemplo). Cada item aponta para a matéria que o sustenta.
import { leaves } from '../../scripts/a2ui-catalog.mjs';
import { parseDataBr } from '../../scripts/datas.mjs';
import { temNoBrasil } from './onde-brasil.ts';

type Block = Record<string, any>;
export type HubPost = { id: number; title: string; slug: string; created_at: string | Date; cover_url?: string | null; blocks: Block[] };
export type HubFonte = { slug: string; title: string; capa?: string };
export type HubItem = { titulo: string; detalhe?: string; data?: string; quando?: string; fonte: HubFonte };
export type HubBloco = { b: Block; fonte: HubFonte };
export type HubModulo = { id: string; titulo: string; descricao: string; itens?: HubItem[]; blocos?: HubBloco[] };

const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const txt = (s: unknown) => (typeof s === 'string' ? s.trim() : typeof s === 'number' ? String(s) : '');
const lista = (v: unknown) => (Array.isArray(v) ? v.map(txt).filter(Boolean) : []);
const noBrasil = (v: unknown) => lista(v).filter((s) => temNoBrasil(s));

// Chave de ordenação da data escrita na fonte: dia completo ("17 de dezembro de 2026") ou só mês/ano
// ("abril de 2027"). Ano sozinho, trimestre ou "em breve" não entram na agenda (não dá para ordenar sem chutar).
export function quandoDe(data: unknown, iso?: unknown): string | null {
  if (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const dia = parseDataBr(txt(data));
  if (dia) return dia;
  const m = norm(data).match(/^(?:em |a partir de )?([a-z]+)(?: de)? (\d{4})$/);
  if (m && MESES.includes(m[1])) return `${m[2]}-${String(MESES.indexOf(m[1]) + 1).padStart(2, '0')}`;
  return null;
}

// Brasília é UTC-3 o ano todo (sem horário de verão desde 2019).
const BRASILIA_OFFSET_MS = -3 * 60 * 60 * 1000;

// Ainda vale: dia >= hoje; mês/ano >= mês atual (fuso de Brasília, onde o leitor está).
export function aindaVale(quando: string, now = new Date()) {
  const hoje = new Date(now.getTime() + BRASILIA_OFFSET_MS).toISOString().slice(0, 10);
  return quando.length === 7 ? quando >= hoje.slice(0, 7) : quando >= hoje;
}

// Texto de evento da Cronologia vira título de item: corta na palavra, sem reticências no meio de número.
const curto = (t: unknown, max = 110) => {
  const s = txt(t);
  if (s.length <= max) return s;
  return `${s.slice(0, max).replace(/\s+\S*$/, '')}…`;
};

// Capa da matéria de origem vira miniatura do item (a mesma imagem com crédito que já está publicada).
const fonteDe = (p: HubPost): HubFonte => (p.cover_url ? { slug: p.slug, title: p.title, capa: p.cover_url } : { slug: p.slug, title: p.title });

// Marcos datados de cada bloco: [título, data como na fonte, iso do código, detalhe].
type Marco = [unknown, unknown, unknown?, string?];
const MARCOS: Record<string, (b: Block) => Marco[]> = {
  FichaJogo: (b) => [[b.nome, b.lancamento, undefined, lista(b.plataformas).join(', ')]],
  FichaTitulo: (b) => [[b.nome, b.estreia, undefined, noBrasil(b.plataformas).join(', ')]],
  Contagem: (b) => [[b.nome, b.data]],
  Premiacao: (b) => [[b.evento, b.data]],
  Calendario: (b) => (b.itens || []).map((i: Block): Marco => [i?.nome, i?.data, i?.iso, lista(i?.onde).join(', ')]),
  Cronologia: (b) => (b.eventos || []).map((e: Block): Marco => [curto(e?.texto), e?.data, e?.iso]),
};

function itemDeMarco(p: HubPost, [titulo, data, iso, detalhe]: Marco, now: Date): HubItem | null {
  const t = txt(titulo);
  const quando = quandoDe(data, iso);
  if (!t || !quando || !aindaVale(quando, now)) return null;
  return { titulo: t, data: txt(data) || undefined, quando, detalhe: detalhe || undefined, fonte: fonteDe(p) };
}

// Mesma matéria e mesma data (ficha e cronologia contando o mesmo marco): fica o primeiro bloco, a ficha.
function unicoPorMateriaEData(itens: HubItem[]) {
  const marcos = new Set<string>();
  return itens.filter((i) => {
    const k = `${i.fonte.slug}|${i.quando}`;
    if (marcos.has(k)) return false;
    marcos.add(k);
    return true;
  });
}

// Datas futuras citadas nas matérias: fichas (lançamento/estreia), calendários, contagens, premiações e cronologias.
function agenda(posts: HubPost[], now: Date, tipos?: (b: Block) => boolean): HubItem[] {
  const out: HubItem[] = [];
  for (const p of posts) {
    for (const b of leaves(p.blocks)) {
      const marcos = Object.hasOwn(MARCOS, b.component) && (!tipos || tipos(b)) ? MARCOS[b.component](b) : [];
      for (const m of marcos) {
        const item = itemDeMarco(p, m, now);
        if (item) out.push(item);
      }
    }
  }
  return dedupe(unicoPorMateriaEData(out)).sort((a, b) => a.quando!.localeCompare(b.quando!));
}

// Nomes pelos quais a mesma obra aparece: "Mado (Window Between Us)" também é "Mado" e "Window Between Us".
// Parêntese que só qualifica ("2ª temporada", "2024", "dublado") não é outro nome.
const QUALIFICA = /\d|temporada|parte|filme|serie|anime|manga|dublad|legendad|remake|live action/;
const chave = (s: string) => norm(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function nomes(titulo: string): string[] {
  const m = titulo.match(/^(.+?)\s*\(([^()]+)\)$/);
  return (m && !QUALIFICA.test(norm(m[2])) ? [titulo, m[1], m[2]] : [titulo]).map(chave);
}

// Mesmo título citado em várias matérias: fica a mais recente (posts chegam do mais novo para o mais antigo).
function dedupe(itens: HubItem[]) {
  const seen = new Set<string>();
  return itens.filter((i) => {
    const ks = nomes(i.titulo);
    if (ks.some((k) => seen.has(k))) return false;
    ks.forEach((k) => seen.add(k));
    return true;
  });
}

// Próximas estreias (filmes e animes): fichas e calendários como na agenda; da Cronologia só entra o evento que é
// estreia ou lançamento de verdade (anúncio e data adiada ficam fora), com o nome da obra no título e o evento no detalhe.
const ESTREIA = /\bestrei|\blanca(?!.*\btrailer)|\bchega/;
const NAO_VALE = /\badiad|\bcancelad|\bdata original|\bprevista originalmente|\banunci/;
function estreias(posts: HubPost[], now: Date): HubItem[] {
  const fichas = agenda(posts, now, (b) => ['FichaTitulo', 'Calendario', 'Contagem'].includes(b.component));
  const vistos = new Set(fichas.flatMap((i) => nomes(i.titulo).map((n) => `${n}|${i.quando!.slice(0, 7)}`)));
  const eventos: HubItem[] = [];
  for (const p of posts) {
    const bs: Block[] = leaves(p.blocks);
    const obra = txt(bs.find((b) => b.component === 'FichaTitulo' && txt(b.nome))?.nome) || txt(bs.find((b) => b.component === 'OndeAssistir' && txt(b.obra))?.obra) || p.title;
    for (const e of bs.filter((b) => b.component === 'Cronologia').flatMap((b) => b.eventos || [])) {
      const t = norm(e?.texto);
      if (!ESTREIA.test(t) || NAO_VALE.test(t)) continue;
      const item = itemDeMarco(p, [obra, e.data, e.iso, curto(e.texto)], now);
      const ks = item ? nomes(obra).map((n) => `${n}|${item.quando!.slice(0, 7)}`) : [];
      if (!item || ks.some((k) => vistos.has(k))) continue;
      ks.forEach((k) => vistos.add(k));
      eventos.push(item);
    }
  }
  return [...fichas, ...eventos].sort((a, b) => a.quando!.localeCompare(b.quando!));
}

function blocos(posts: HubPost[], ok: (b: Block) => boolean, max: number): HubBloco[] {
  const out: HubBloco[] = [];
  for (const p of posts) {
    for (const b of leaves(p.blocks)) {
      if (out.length >= max) return out;
      if (ok(b)) {
        out.push({ b, fonte: fonteDe(p) });
        break; // um bloco por matéria: o hub mostra assuntos diferentes
      }
    }
  }
  return out;
}

function itens(posts: HubPost[], map: (b: Block, p: HubPost) => HubItem[] | HubItem | null) {
  const out: HubItem[] = [];
  for (const p of posts) for (const b of leaves(p.blocks)) {
    const r = map(b, p);
    if (r) out.push(...(Array.isArray(r) ? r : [r]));
  }
  return dedupe(out);
}

const numerico = (b: Block) => (b.itens || b.pontos || []).filter((i: Block) => typeof i?.valor === 'number' || /\d/.test(txt(i?.valor))).length >= 2;
const BILHETERIA = /bilheteria|arrecad|box office|ingressos/;
const textoDoBloco = (b: Block) => norm([b.titulo, b.unidade, ...(b.itens || []).map((i: Block) => `${txt(i?.rotulo)} ${txt(i?.nome)}`)].join(' '));

function requisitos(b: Block, p: HubPost): HubItem | null {
  if (b.component !== 'Requisitos' || !txt(b.jogo)) return null;
  const nivel = (b.niveis || []).find((n: Block) => /recomend/i.test(txt(n?.nome))) || (b.niveis || [])[0];
  if (!nivel) return null;
  const partes = [txt(nivel.gpu), txt(nivel.cpu), nivel.ram ? `${txt(nivel.ram)} de RAM` : ''].filter(Boolean);
  if (!partes.length) return null;
  return { titulo: txt(b.jogo), detalhe: `${txt(nivel.nome) || 'Requisitos'}: ${partes.join(' · ')}`, fonte: fonteDe(p) };
}

function precos(b: Block, p: HubPost): HubItem[] | HubItem | null {
  if (b.component === 'HistoricoPrecos' && txt(b.produto) && txt(b.menor)) return { titulo: txt(b.produto), detalhe: `Menor preço citado: ${txt(b.menor)}`, fonte: fonteDe(p) };
  if (b.component !== 'Precos') return null;
  return (b.itens || []).filter((i: Block) => txt(i?.rotulo) && txt(i?.valor)).slice(0, 3).map((i: Block) => ({ titulo: txt(i.rotulo), detalhe: txt(i.valor), fonte: fonteDe(p) }));
}

function notas(b: Block, p: HubPost): HubItem | null {
  if (b.component !== 'Notas') return null;
  const n = (b.itens || []).filter((i: Block) => txt(i?.veiculo) && txt(i?.nota)).slice(0, 3);
  return n.length ? { titulo: p.title, detalhe: n.map((i: Block) => `${txt(i.veiculo)} ${txt(i.nota)}`).join(' · '), fonte: fonteDe(p) } : null;
}

// Obra inédita: a ficha só tem estreia futura e nada indica temporada anterior. Ainda não dá para assistir em lugar
// nenhum, mesmo que a matéria cite quem vai distribuir (ex.: filme da Crunchyroll para 2027).
function ineditas(posts: HubPost[], now: Date): Set<string> {
  const ano = Number(new Date(now.getTime() + BRASILIA_OFFSET_MS).toISOString().slice(0, 4));
  const futura = (estreia: string) => {
    const quando = quandoDe(estreia);
    if (quando) return aindaVale(quando, now);
    return Number(estreia.match(/\b(\d{4})\b/)?.[1] ?? 0) > ano;
  };
  const out = new Set<string>();
  for (const p of posts) for (const b of leaves(p.blocks) as Block[]) {
    if (b.component !== 'FichaTitulo' || !txt(b.nome) || txt(b.temporadas) || /temporada/.test(norm(p.title))) continue;
    if (futura(txt(b.estreia))) nomes(txt(b.nome)).forEach((n) => out.add(n));
  }
  return out;
}

function ondeAssistir(b: Block, p: HubPost, fora: Set<string>): HubItem | null {
  const inedita = (nome: string) => nomes(nome).some((n) => fora.has(n));
  if (b.component === 'OndeAssistir' && txt(b.obra)) {
    // Serviço com data própria diz quando entra no catálogo; sem data, obra inédita fica fora.
    const s = (b.itens || [])
      .filter((i: Block) => temNoBrasil(txt(i?.servico), txt(i?.regiao)) && (txt(i?.data) || !inedita(txt(b.obra))))
      .map((i: Block) => [txt(i.servico), txt(i.data)].filter(Boolean).join(' a partir de '));
    return s.length ? { titulo: txt(b.obra), detalhe: s.join(' · '), fonte: fonteDe(p) } : null;
  }
  if (b.component !== 'FichaTitulo' || !txt(b.nome) || inedita(txt(b.nome))) return null;
  const s = noBrasil(b.plataformas);
  return s.length ? { titulo: txt(b.nome), detalhe: s.join(' · '), fonte: fonteDe(p) } : null;
}

function temporada(b: Block, p: HubPost): HubItem | null {
  if (b.component !== 'FichaTitulo' || !txt(b.nome) || (b.tipo && b.tipo !== 'anime')) return null;
  const detalhe = [txt(b.temporadas) && `${txt(b.temporadas)} temporada(s)`, txt(b.episodios) && `${txt(b.episodios)} episódios`, txt(b.estreia) && `estreia: ${txt(b.estreia)}`, noBrasil(b.plataformas).join(', ')].filter(Boolean).join(' · ');
  return detalhe ? { titulo: txt(b.nome), detalhe, fonte: fonteDe(p) } : null;
}

function episodios(b: Block, p: HubPost, now: Date): HubItem[] | null {
  if (b.component !== 'Episodios') return null;
  const serie = txt(b.serie) || p.title;
  const onde = (b.onde || []).filter((o: Block) => temNoBrasil(txt(o?.servico), txt(o?.regiao))).map((o: Block) => txt(o.servico)).join(', ');
  const futuros = (b.itens || []).map((i: Block) => ({ i, quando: quandoDe(i?.data) })).filter((x: { quando: string | null }) => x.quando && aindaVale(x.quando, now));
  // Sem data futura, o módulo mostra o episódio mais recente citado (o leitor sabe onde a série está).
  const escolhidos = futuros.length ? futuros.slice(0, 2) : (b.itens || []).slice(-1).map((i: Block) => ({ i, quando: quandoDe(i?.data) }));
  return escolhidos.filter((x: Block) => txt(x.i?.titulo)).map((x: Block) => ({
    titulo: `${serie}${x.i.numero ? `, episódio ${txt(x.i.numero)}` : ''}`,
    detalhe: [txt(x.i.titulo), onde].filter(Boolean).join(' · '),
    data: txt(x.i.data) || undefined,
    quando: x.quando || undefined,
    fonte: fonteDe(p),
  }));
}

function premiacao(b: Block, p: HubPost): HubItem | null {
  if (b.component !== 'Premiacao' || !txt(b.evento)) return null;
  const cats = (b.categorias || []).filter((c: Block) => txt(c?.categoria));
  const venc = cats.filter((c: Block) => txt(c.vencedor));
  const detalhe = venc.length ? venc.slice(0, 2).map((c: Block) => `${txt(c.categoria)}: ${txt(c.vencedor)}`).join(' · ') : `${cats.length} categorias`;
  return cats.length ? { titulo: txt(b.evento), data: txt(b.data) || undefined, detalhe, fonte: fonteDe(p) } : null;
}

function pessoas(b: Block, p: HubPost): HubItem[] | null {
  // Ficha de obra: quem criou ou dirigiu (álbum, clipe, filme), com o nome da obra como papel.
  if (b.component === 'FichaTitulo' && txt(b.nome)) {
    const quem = [...new Set([txt(b.criacao), txt(b.direcao)].filter(Boolean))];
    return quem.length ? quem.map((q) => ({ titulo: q, detalhe: `${txt(b.criacao) === q ? 'Criação' : 'Direção'}: ${txt(b.nome)}`, fonte: fonteDe(p) })) : null;
  }
  if (b.component !== 'Elenco') return null;
  return (b.pessoas || []).filter((x: Block) => txt(x?.nome) && txt(x?.papel)).slice(0, 3).map((x: Block) => ({ titulo: txt(x.nome), detalhe: txt(x.papel), fonte: fonteDe(p) }));
}

const MAX_ITENS = 6;
const corta = (m: HubModulo): HubModulo => ({ ...m, itens: m.itens?.slice(0, MAX_ITENS) });
const temConteudo = (m: HubModulo) => Boolean(m.itens?.length || m.blocos?.length);

// Módulos de cada nicho, na ordem em que aparecem. Só entram os que têm dado gravado.
export function buildHub(niche: string, posts: HubPost[], now = new Date()): HubModulo[] {
  const ficha = (c: string) => (b: Block) => [c, 'Calendario', 'Contagem', 'Cronologia'].includes(b.component);
  // Números citados (Numeros com 2+ itens): o bloco é renderizado como está na matéria, com link para ela.
  const numeros: HubModulo = { id: 'numeros', titulo: 'Em números', descricao: 'Dados citados nas matérias recentes', blocos: blocos(posts, (b) => b.component === 'Numeros' && (b.itens || []).length >= 2 && !BILHETERIA.test(textoDoBloco(b)), 2) };
  const mods: HubModulo[] = [];
  const fora = ineditas(posts, now);
  if (niche === 'games') {
    mods.push(
      { id: 'lancamentos', titulo: 'Próximos lançamentos', descricao: 'Datas confirmadas nas matérias', itens: agenda(posts, now, ficha('FichaJogo')) },
      { id: 'precos', titulo: 'Preços e ofertas', descricao: 'Valores citados nas matérias', itens: itens(posts, precos) },
      { id: 'requisitos', titulo: 'Requisitos de PC', descricao: 'Configuração oficial divulgada', itens: itens(posts, requisitos) },
      { id: 'notas', titulo: 'Notas da crítica', descricao: 'Notas atribuídas a quem deu', itens: itens(posts, notas) },
      { id: 'rankings', titulo: 'Rankings', descricao: 'Listas com números da fonte', blocos: blocos(posts, (b) => b.component === 'Ranking' && (b.itens || []).length >= 3, 2) },
    );
  } else if (niche === 'filmes') {
    mods.push(
      { id: 'estreias', titulo: 'Próximas estreias', descricao: 'Datas confirmadas nas matérias', itens: estreias(posts, now) },
      { id: 'streaming', titulo: 'Onde assistir', descricao: 'Serviços disponíveis no Brasil', itens: itens(posts, (b, p) => ondeAssistir(b, p, fora)) },
      { id: 'bilheteria', titulo: 'Bilheteria', descricao: 'Números de arrecadação citados', blocos: blocos(posts, (b) => ['Ranking', 'Barras', 'Numeros'].includes(b.component) && BILHETERIA.test(textoDoBloco(b)), 2) },
      { id: 'notas', titulo: 'Notas da crítica', descricao: 'Notas atribuídas a quem deu', itens: itens(posts, notas) },
    );
  } else if (niche === 'animes') {
    mods.push(
      { id: 'temporadas', titulo: 'Temporadas', descricao: 'Fichas dos animes nas matérias', itens: itens(posts, temporada) },
      { id: 'episodios', titulo: 'Episódios', descricao: 'Próximos episódios ou o mais recente citado', itens: itens(posts, (b, p) => episodios(b, p, now)) },
      { id: 'estreias', titulo: 'Próximas estreias', descricao: 'Datas confirmadas nas matérias', itens: estreias(posts, now) },
      { id: 'streaming', titulo: 'Onde assistir', descricao: 'Serviços disponíveis no Brasil', itens: itens(posts, (b, p) => ondeAssistir(b, p, fora)) },
    );
  } else if (niche === 'cultura_pop') {
    mods.push(
      { id: 'eventos', titulo: 'Agenda de eventos', descricao: 'Datas confirmadas nas matérias', itens: agenda(posts, now) },
      { id: 'premiacoes', titulo: 'Premiações', descricao: 'Vencedores e indicados citados', itens: itens(posts, premiacao) },
      { id: 'artistas', titulo: 'Artistas em destaque', descricao: 'Quem aparece nas matérias e em qual papel', itens: itens(posts, pessoas) },
    );
  } else if (niche === 'tech_ai') {
    mods.push(
      { id: 'benchmarks', titulo: 'Benchmarks', descricao: 'Comparações com números da fonte', blocos: blocos(posts, (b) => ['Barras', 'Ranking', 'Serie'].includes(b.component) && numerico(b), 2) },
      { id: 'comparadores', titulo: 'Comparadores', descricao: 'Especificações e lado a lado', blocos: blocos(posts, (b) => ['Comparacao', 'Especificacoes', 'Requisitos'].includes(b.component), 2) },
      { id: 'lancamentos', titulo: 'Próximos lançamentos', descricao: 'Datas confirmadas nas matérias', itens: agenda(posts, now) },
      { id: 'precos', titulo: 'Preços', descricao: 'Valores citados nas matérias', itens: itens(posts, precos) },
    );
  }
  if (mods.length) mods.push(numeros);
  return mods.map(corta).filter(temConteudo);
}
