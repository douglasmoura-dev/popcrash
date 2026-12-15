// Home generativa (#268): módulos da home montados pelo CÓDIGO a partir dos blocos A2UI já gravados nas matérias
// publicadas. Nada de IA por visita e nada inventado: cada item vem de um bloco validado na geração (dado da fonte)
// ou da contagem das próprias matérias do PopCrash. Módulo sem dado suficiente some (devolve vazio/null).
// Tudo aceita `niche` para as páginas de categoria (#269) reusarem.
import { splitContent, leaves } from '../../scripts/a2ui.mjs';
import { parseDataBr } from '../../scripts/datas.mjs';
import { tagSlug } from './tags.ts';

export type RadarPost = {
  id: number;
  title: string;
  slug: string;
  niche: string | null;
  tags: string[];
  excerpt?: string | null;
  cover_url?: string | null;
  created_at: string | Date;
  content?: string | null;
};

type Bloco = Record<string, any>;
const H = 36e5;
const ms = (d: string | Date) => new Date(d).getTime();
const LANCA = /\b(estreia|estreiam|estreou|lancamento|lanca|chega|chegam)\b/;
const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Blocos folha de uma matéria (Enquete/Calendario podem estar dentro de Abas/Secao).
export function blocosDe(p: Pick<RadarPost, 'content'>): Bloco[] {
  if (!p.content) return [];
  try {
    return leaves(splitContent(p.content).blocks) as Bloco[];
  } catch {
    return [];
  }
}

// Hoje em Brasília (o servidor roda em UTC), em ISO aaaa-mm-dd.
export function hojeBrasilia(now = Date.now()) {
  return new Date(now - 3 * H).toISOString().slice(0, 10);
}

// ---------- Próximos lançamentos ----------
export type ItemAgendaHome = {
  nome: string;
  data: string;
  iso: string;
  onde?: string[];
  horario?: string;
  fuso?: string;
  status?: string;
  href: string;
  materia: string;
  niche: string | null;
};

// Datas de lançamento/estreia gravadas nos blocos (Calendario, Contagem, FichaJogo, FichaTitulo). Só data completa
// (dia/mês/ano) e de hoje em diante. Mesmo título em várias matérias: vale a matéria MAIS RECENTE (a data pode ter
// mudado, ex.: adiamento), e não a data mais cedo.
export function agenda(posts: RadarPost[], { now = Date.now(), niche = null as string | null, limite = 8, horizonteDias = 730 } = {}): ItemAgendaHome[] {
  const hoje = hojeBrasilia(now);
  const fim = new Date(ms(hoje) + horizonteDias * 24 * H).toISOString().slice(0, 10);
  const porNome = new Map<string, ItemAgendaHome & { t: number }>();
  const recentes = [...posts].filter((p) => !niche || p.niche === niche).sort((a, b) => ms(b.created_at) - ms(a.created_at));
  for (const p of recentes) {
    const base = { href: `/posts/${p.slug}`, materia: p.title, niche: p.niche };
    const itens: Omit<ItemAgendaHome, 'href' | 'materia' | 'niche'>[] = [];
    const blocos = blocosDe(p);
    // Ficha sem data: usa o evento da Cronologia da MESMA matéria que cita o título e fala de estreia/lançamento
    // (dado já validado na fonte; ex.: post 281, FichaTitulo sem estreia e Cronologia com "Estreia oficial de ...").
    const daCronologia = (nome: string) => {
      const n = norm(nome);
      for (const c of blocos) {
        if (c.component !== 'Cronologia' || !Array.isArray(c.eventos)) continue;
        const e = c.eventos.find((e: Bloco) => typeof e?.iso === 'string' && typeof e?.texto === 'string' && norm(e.texto).includes(n) && LANCA.test(norm(e.texto)));
        if (e) return { data: String(e.data), iso: String(e.iso) };
      }
      return null;
    };
    for (const b of blocos) {
      if (b.component === 'Calendario' && Array.isArray(b.itens)) {
        for (const i of b.itens) {
          if (typeof i?.nome === 'string' && typeof i?.iso === 'string') {
            itens.push({ nome: i.nome, data: i.data, iso: i.iso, ...(i.onde?.length ? { onde: i.onde } : {}), ...(i.horario && i.fuso ? { horario: i.horario, fuso: i.fuso } : {}), ...(i.status === 'adiado' ? { status: 'adiado' } : {}) });
          }
        }
      } else if (b.component === 'Contagem' && typeof b.nome === 'string' && typeof b.iso === 'string') {
        itens.push({ nome: b.nome, data: b.data, iso: b.iso, ...(b.horario && b.fuso ? { horario: b.horario, fuso: b.fuso } : {}) });
      } else if ((b.component === 'FichaJogo' || b.component === 'FichaTitulo') && typeof b.nome === 'string') {
        const texto = b.component === 'FichaJogo' ? b.lancamento : b.estreia;
        const iso = typeof texto === 'string' ? parseDataBr(texto) : null;
        const quando = iso ? { data: texto as string, iso } : daCronologia(b.nome);
        const onde = b.plataformas?.length ? b.plataformas : typeof b.onde === 'string' ? [b.onde] : [];
        if (quando) itens.push({ nome: b.nome, ...quando, ...(onde.length ? { onde } : {}) });
      }
    }
    for (const i of itens) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(i.iso) || !i.data) continue;
      const k = norm(i.nome);
      if (!k || porNome.has(k)) continue; // a matéria mais recente já definiu a data deste título
      porNome.set(k, { ...i, ...base, t: ms(p.created_at) });
    }
  }
  return [...porNome.values()]
    .filter((i) => i.iso >= hoje && i.iso <= fim)
    .sort((a, b) => a.iso.localeCompare(b.iso) || a.nome.localeCompare(b.nome))
    .slice(0, limite)
    .map(({ t, ...i }) => i);
}

// ---------- Radar editorial (tendências com metodologia) ----------
export type AssuntoRadar = { nome: string; slug: string; materias: number };
export type PainelRadar = { niche: string | null; assuntos: AssuntoRadar[] };

// Metodologia exibida junto do módulo (o leitor sabe o que está sendo medido).
export const METODOLOGIA_RADAR = (dias: number) =>
  `Assuntos com mais matérias publicadas pelo PopCrash nos últimos ${dias} dias. Conta matérias, não acessos; uma matéria conta uma vez por assunto.`;

// Tags genéricas que não dizem o assunto (nome da editoria etc.).
const GENERICAS = new Set(['games', 'jogos', 'filmes', 'series', 'filmes e series', 'animes', 'anime', 'cultura pop', 'tecnologia', 'tech', 'ia', 'tech ia', 'noticias', 'lancamentos', 'trailer', 'streaming', 'cinema', 'filme', 'serie', 'elenco', 'atores', 'suspense', 'rpg', 'pc', 'brasil']);

export function radarAssuntos(posts: RadarPost[], { now = Date.now(), dias = 7, niche = null as string | null, limite = 6, minimo = 2 } = {}): AssuntoRadar[] {
  const desde = now - dias * 24 * H;
  const mapa = new Map<string, AssuntoRadar>();
  for (const p of posts) {
    if (ms(p.created_at) < desde || ms(p.created_at) > now) continue;
    if (niche && p.niche !== niche) continue;
    const vistos = new Set<string>();
    for (const tag of p.tags || []) {
      const slug = tagSlug(tag);
      if (slug.length < 2 || vistos.has(slug) || GENERICAS.has(norm(tag))) continue;
      vistos.add(slug);
      const a = mapa.get(slug) ?? { nome: tag.trim(), slug, materias: 0 };
      a.materias++;
      mapa.set(slug, a);
    }
  }
  return [...mapa.values()]
    .filter((a) => a.materias >= minimo)
    .sort((a, b) => b.materias - a.materias || a.nome.localeCompare(b.nome))
    .slice(0, limite);
}

// Painéis do radar: "Tudo" + uma aba por editoria com 2+ assuntos. Menos de 2 assuntos no geral = módulo some.
export function radar(posts: RadarPost[], niches: readonly string[], opts: { now?: number; dias?: number } = {}): PainelRadar[] {
  const geral = radarAssuntos(posts, opts);
  if (geral.length < 2) return [];
  const porEditoria = niches
    .map((n) => ({ niche: n, assuntos: radarAssuntos(posts, { ...opts, niche: n, limite: 5 }) }))
    .filter((p) => p.assuntos.length >= 2);
  return [{ niche: null, assuntos: geral }, ...porEditoria];
}

// ---------- Resumo do dia ----------
export type ItemResumo = { titulo: string; href: string; resumo: string; niche: string | null; cover_url: string | null; created_at: string };

// Primeiro item do "Em resumo" (Destaques) da matéria; sem ele, o excerpt. Texto já revisado na geração.
function linhaResumo(p: RadarPost) {
  const d = blocosDe(p).find((b) => b.component === 'Destaques' && Array.isArray(b.itens) && typeof b.itens[0] === 'string');
  const t = (d?.itens[0] as string | undefined) || p.excerpt || '';
  return t.length > 180 ? `${t.slice(0, 177).replace(/\s+\S*$/, '')}…` : t;
}

// Uma matéria por editoria primeiro (variedade), depois as mais recentes; janela de 24 h. Menos de 3 = some.
export function resumoDoDia(posts: RadarPost[], { now = Date.now(), horas = 24, limite = 5, niche = null as string | null, minimo = 3 } = {}): ItemResumo[] {
  const janela = posts
    .filter((p) => ms(p.created_at) >= now - horas * H && ms(p.created_at) <= now && (!niche || p.niche === niche))
    .sort((a, b) => ms(b.created_at) - ms(a.created_at));
  const vistos = new Set<string | null>();
  const primeiro = janela.filter((p) => (vistos.has(p.niche) ? false : (vistos.add(p.niche), true)));
  const escolhidos = [...primeiro, ...janela.filter((p) => !primeiro.includes(p))].slice(0, limite);
  const itens = escolhidos
    .map((p) => ({ titulo: p.title, href: `/posts/${p.slug}`, resumo: linhaResumo(p), niche: p.niche, cover_url: p.cover_url ?? null, created_at: new Date(p.created_at).toISOString() }))
    .filter((i) => i.resumo)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return itens.length >= minimo ? itens : [];
}

// ---------- Enquete da semana ----------
export type EnqueteHome = { slug: string; materia: string; pergunta: string; opcoes: string[]; formato?: string };

// Enquete da matéria mais recente (janela de 7 dias) que tem uma. Os votos continuam ligados à matéria (slug).
export function enqueteRecente(posts: RadarPost[], { now = Date.now(), dias = 7, niche = null as string | null } = {}): EnqueteHome | null {
  const janela = posts
    .filter((p) => ms(p.created_at) >= now - dias * 24 * H && ms(p.created_at) <= now && (!niche || p.niche === niche))
    .sort((a, b) => ms(b.created_at) - ms(a.created_at));
  for (const p of janela) {
    const b = blocosDe(p).find((x) => x.component === 'Enquete' && typeof x.pergunta === 'string' && Array.isArray(x.opcoes) && x.opcoes.length >= 2);
    if (b) return { slug: p.slug, materia: p.title, pergunta: b.pergunta, opcoes: b.opcoes, ...(b.formato ? { formato: b.formato } : {}) };
  }
  return null;
}

// ---------- Tudo junto ----------
export type ModulosHome = {
  resumo: ItemResumo[];
  radar: PainelRadar[];
  agenda: ItemAgendaHome[];
  enquete: EnqueteHome | null;
  metodologia: string;
};

export function modulosHome(posts: RadarPost[], niches: readonly string[], { now = Date.now(), dias = 7 } = {}): ModulosHome {
  return {
    resumo: resumoDoDia(posts, { now }),
    radar: radar(posts, niches, { now, dias }),
    agenda: agenda(posts, { now }),
    enquete: enqueteRecente(posts, { now }),
    metodologia: METODOLOGIA_RADAR(dias),
  };
}

// Quantos módulos aparecem (métrica da eval e do teste de "oculta sem dados").
export const modulosVisiveis = (m: ModulosHome) =>
  [m.resumo.length > 0 && 'resumo', m.radar.length > 0 && 'radar', m.agenda.length >= 2 && 'agenda', m.enquete && 'enquete'].filter(Boolean) as string[];
