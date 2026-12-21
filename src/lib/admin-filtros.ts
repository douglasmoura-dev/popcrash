// Filtros da lista do backoffice: tudo mora na URL (/admin?s=...&n=...), validado contra as opções daqui.
// Módulo puro (sem banco): a consulta fica em admin-lista.ts.
export const FILAS = ['pendentes', 'publicadas', 'reprovadas', 'todas'] as const;
export type Fila = (typeof FILAS)[number];

export const PERIODOS = [
  { key: '', label: 'Qualquer data' },
  { key: 'hoje', label: 'Hoje' },
  { key: '7', label: 'Últimos 7 dias' },
  { key: '30', label: 'Últimos 30 dias' },
] as const;

// filas: em quais filas a opção faz sentido.
export const SITUACOES: readonly { key: string; label: string; filas: readonly Fila[] }[] = [
  { key: '', label: 'Qualquer situação', filas: FILAS },
  { key: 'livre', label: 'Sem ressalva do agente', filas: ['pendentes'] },
  { key: 'segurada', label: 'Segurada pelo agente', filas: ['pendentes'] },
  { key: 'fixada', label: 'Fixada na home', filas: ['publicadas', 'todas'] },
  { key: 'sem-capa', label: 'Sem capa', filas: FILAS },
  { key: 'sem-fonte', label: 'Sem fonte', filas: FILAS },
];

export const INSTAGRAM = [
  { key: '', label: 'Instagram: todas' },
  { key: 'marcada', label: 'Vai para o Instagram' },
  { key: 'publicada', label: 'Já no Instagram' },
  { key: 'erro', label: 'Falhou no Instagram' },
  { key: 'fora', label: 'Fora do Instagram' },
] as const;

export const ORDENS = [
  { key: '', label: 'Mais novas primeiro' },
  { key: 'antigas', label: 'Mais antigas primeiro' },
] as const;

export const SEM_CATEGORIA = 'sem';
export const POR_PAGINA = 30;
const MAX_PAGINA = 1000;

export type Filtros = { s: Fila; q: string; n: string; d: string; f: string; ig: string; o: string; p: number };
type Bruto = Record<string, string | string[] | undefined>;

const um = (v: string | string[] | undefined) => String((Array.isArray(v) ? v[0] : v) ?? '');
const opcao = (v: string, ops: readonly { key: string }[]) => (ops.some((o) => o.key === v) ? v : '');

export const situacoesDe = (s: Fila) => SITUACOES.filter((x) => x.filas.includes(s));

// Valor desconhecido cai no padrão; `nichos` são as categorias que existem no site.
export function lerFiltros(sp: Bruto, nichos: readonly string[]): Filtros {
  const s = FILAS.find((f) => f === um(sp.s)) ?? 'pendentes';
  const n = um(sp.n);
  const p = Number(um(sp.p));
  return {
    s,
    q: um(sp.q).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 100),
    n: n === SEM_CATEGORIA || nichos.includes(n) ? n : '',
    d: opcao(um(sp.d), PERIODOS),
    f: opcao(um(sp.f), situacoesDe(s)),
    ig: opcao(um(sp.ig), INSTAGRAM),
    o: opcao(um(sp.o), ORDENS),
    p: Number.isInteger(p) && p > 1 ? Math.min(p, MAX_PAGINA) : 1,
  };
}

// Endereço da lista. Mudar qualquer filtro volta para a página 1.
export function urlDaLista(f: Filtros, muda: Partial<Filtros> = {}): string {
  const x = { ...f, p: 1, ...muda };
  const qs = new URLSearchParams({ s: x.s });
  for (const k of ['q', 'n', 'd', 'f', 'ig', 'o'] as const) if (x[k]) qs.set(k, x[k]);
  if (x.p > 1) qs.set('p', String(x.p));
  return `/admin?${qs}`;
}

// A ordem não conta como filtro: não esconde nada.
export const temFiltro = (f: Filtros) => Boolean(f.q || f.n || f.d || f.f || f.ig);

export type Conjuntos = { seguradas: number[]; fixadas: number[]; instagram: number[] };

// WHERE parametrizado. `status` null = todas as filas.
export function condicao(f: Filtros, status: string | null, nichos: readonly string[], c: Conjuntos): { where: string; params: unknown[] } {
  const params: unknown[] = [];
  const p = (v: unknown) => `$${params.push(v)}`;
  const e: string[] = [];
  const ids = (v: number[], dentro = true) => e.push(dentro ? `id = ANY(${p(v)}::bigint[])` : `NOT (id = ANY(${p(v)}::bigint[]))`);

  if (status !== null) e.push(`status::text = ${p(status)}`);
  if (f.q) e.push(`title ILIKE ${p(`%${f.q.replace(/[\\%_]/g, (x) => `\\${x}`)}%`)}`);
  if (f.n === SEM_CATEGORIA) e.push(`(niche IS NULL OR NOT (niche::text = ANY(${p([...nichos])}::text[])))`);
  else if (f.n) e.push(`niche::text = ${p(f.n)}`);
  // "Hoje" é o dia de Brasília; o banco roda em UTC.
  if (f.d === 'hoje') e.push("created_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'");
  else if (f.d) e.push(`created_at >= now() - make_interval(days => ${p(Number(f.d))}::int)`);
  if (f.f === 'sem-capa') e.push("COALESCE(cover_url, '') = ''");
  if (f.f === 'sem-fonte') e.push("COALESCE(source_url, '') = ''");
  if (f.f === 'segurada') ids(c.seguradas);
  if (f.f === 'livre') ids(c.seguradas, false);
  if (f.f === 'fixada') ids(c.fixadas);
  if (f.ig) ids(c.instagram, f.ig !== 'fora');
  return { where: e.length ? e.join(' AND ') : 'TRUE', params };
}
