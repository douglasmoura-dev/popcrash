// Indicadores agregados da telemetria de IA (tabela llm_runs, gravada pelo fill-news com LLM_TELEMETRY_DB=1).
// Uma linha por matéria criada: modelo, tokens, custo estimado, tempo, componentes, rejeitados, fallbacks.

export type RunData = {
  provider?: string | null;
  model?: string | null;
  tier?: string | null;
  calls?: number;
  failures?: number;
  cached?: number;
  tokens_in?: number;
  tokens_out?: number;
  usd?: number;
  ms_total?: number;
  nicho?: string | null;
  componentes?: string[];
  rejeitados?: string[];
  fallbacks?: string[];
};

export type Metrics = {
  materias: number;
  custoTotal: number;
  custoMedio: number;
  tokensMedio: number;
  tempoMedioS: number;
  semBlocos: number;
  comFallback: number;
  falhasPorMateria: number;
  cacheHits: number;
  modelos: [string, number][];
  niveis: [string, number][];
  componentes: [string, number][];
  rejeitados: [string, number][];
  nichos: [string, { n: number; usd: number }][];
};

// Os dados vêm do jsonb gravado pelo fill-news: tudo é conferido antes de somar ou exibir
// (número finito e não negativo, textos curtos, listas limitadas); o resto vira 0 ou some.
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(v, 1e9) : 0);
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : null);
const list = (v: unknown) => (Array.isArray(v) ? v.slice(0, 50).map(text).filter((x): x is string => x !== null) : []);
const top = (m: Map<string, number>, n = 8) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) || 0) + 1);

export function aggregate(input: unknown): Metrics {
  const rows = (Array.isArray(input) ? input : []).filter((r): r is RunData => !!r && typeof r === 'object');
  const modelos = new Map<string, number>();
  const niveis = new Map<string, number>();
  const comps = new Map<string, number>();
  const rejs = new Map<string, number>();
  const nichos = new Map<string, { n: number; usd: number }>();
  let usd = 0, tokens = 0, ms = 0, semBlocos = 0, comFallback = 0, falhas = 0, cache = 0;
  for (const r of rows) {
    usd += num(r.usd);
    tokens += num(r.tokens_in) + num(r.tokens_out);
    ms += num(r.ms_total);
    falhas += num(r.failures);
    cache += num(r.cached);
    const model = text(r.model);
    if (model) bump(modelos, `${text(r.provider) || '?'}:${model}`);
    const tier = text(r.tier);
    if (tier) bump(niveis, tier);
    const c = list(r.componentes);
    if (!c.length) semBlocos++;
    c.forEach((x) => bump(comps, x));
    list(r.rejeitados).forEach((x) => bump(rejs, x));
    if (list(r.fallbacks).length) comFallback++;
    const k = text(r.nicho) || 'sem nicho';
    const cur = nichos.get(k) || { n: 0, usd: 0 };
    nichos.set(k, { n: cur.n + 1, usd: cur.usd + num(r.usd) });
  }
  const n = rows.length;
  return {
    materias: n,
    custoTotal: usd,
    custoMedio: n ? usd / n : 0,
    tokensMedio: n ? Math.round(tokens / n) : 0,
    tempoMedioS: n ? Math.round(ms / n / 100) / 10 : 0,
    semBlocos,
    comFallback,
    falhasPorMateria: n ? Math.round((falhas / n) * 100) / 100 : 0,
    cacheHits: cache,
    modelos: top(modelos),
    niveis: top(niveis),
    componentes: top(comps, 12),
    rejeitados: top(rejs, 12),
    nichos: [...nichos.entries()].sort((a, b) => b[1].n - a[1].n),
  };
}
