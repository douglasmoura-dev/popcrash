// Rollout do Generative Journalism (#97): flags, canário estável por matéria e decisão de promover/reverter.
// Tudo por env, sem schema novo. Rollback = GJ_MODE=off (ou GJ_KILL=1): o fill-news volta a gerar e o site a
// renderizar só o formato legado; o conteúdo legado nunca é apagado, então voltar não perde matéria.
//   GJ_MODE      off (padrão) | shadow (gera e avalia, publica legado) | canary (GJ_CANARY_PCT% das matérias) | on
//   GJ_CANARY_PCT 0-100, padrão 10
//   GJ_NICHES    nichos liberados, separados por vírgula (padrão: todos)
//   GJ_KILL      1 desliga tudo na hora, vale mais que GJ_MODE
import { createHash } from 'node:crypto';
import { checkTargets, articleRegressions } from './evals/article-score.mjs';

const MODES = new Set(['off', 'shadow', 'canary', 'on']);

/** @param {Record<string, string | undefined>} [env] */
export function gjConfig(env = process.env) {
  const mode = String(env.GJ_MODE || 'off').trim().toLowerCase();
  const pct = Number(env.GJ_CANARY_PCT ?? 10);
  const niches = String(env.GJ_NICHES || '').split(',').map((s) => s.trim()).filter(Boolean);
  return {
    mode: env.GJ_KILL === '1' || !MODES.has(mode) ? 'off' : mode,
    canaryPct: Number.isFinite(pct) ? Math.min(Math.max(Math.round(pct), 0), 100) : 10,
    niches,
  };
}

// Balde 0-99 estável pela chave da matéria (url da fonte ou id): a mesma matéria cai sempre no mesmo grupo.
export function bucket(key) {
  return createHash('sha256').update(String(key)).digest().readUInt32BE(0) % 100;
}

// Formato de uma matéria: 'legado', 'generativo' ou 'sombra' (gera o generativo só para avaliar, publica legado).
export function formatFor({ key, niche }, cfg = gjConfig()) {
  if (cfg.mode === 'off') return 'legado';
  if (cfg.niches.length && !cfg.niches.includes(niche)) return 'legado';
  if (cfg.mode === 'shadow') return 'sombra';
  if (cfg.mode === 'on') return 'generativo';
  return bucket(key) < cfg.canaryPct ? 'generativo' : 'legado';
}

// Decide o canário comparando o grupo generativo com o legado do mesmo período.
//   reverter: quebrou meta dura (schema inválido, fato inventado, duplicação) ou regrediu contra o legado
//   promover: bate as metas do #97, sem regressão, com amostra mínima
//   manter:   sem amostra suficiente
export function canaryDecision(canary, legacy, { minSample = 20, tol = 2 } = {}) {
  const t = checkTargets(canary);
  const hard = ['validade', 'fatos_inventados', 'duplicacoes'].filter((k) => !t[k]);
  // Contra o legado não se compara adequação visual (o legado não tem blocos): só o que os dois devem ter igual.
  const fair = Object.fromEntries(['narrativa', 'factualidade', 'acessibilidade', 'seo', 'performance'].map((k) => [k, legacy?.[k]]));
  const reg = articleRegressions(canary, { ...fair, fatos_inventados: legacy?.fatos_inventados, duplicacoes: legacy?.duplicacoes }, tol);
  if (hard.length || reg.length) return { decisao: 'reverter', motivos: [...hard.map((k) => `meta ${k}`), ...reg] };
  if (canary.materias < minSample) return { decisao: 'manter', motivos: [`amostra ${canary.materias}/${minSample}`] };
  if (!t.adequacao_visual_elegiveis) return { decisao: 'manter', motivos: ['adequação visual abaixo de 95%'] };
  return { decisao: 'promover', motivos: [] };
}
