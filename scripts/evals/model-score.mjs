// Pontuação dos evals entre modelos (Free First): o mesmo corpus, o mesmo motor, só o modelo muda.
// Entrada de cada linha: o que o modelo escreveu + o plano do motor + a telemetria da chamada.
import { scoreArticle } from './article-score.mjs';
import { scoreItem } from './a2ui-score.mjs';
import { splitContent, withSurface } from '../a2ui.mjs';
import { isCopy } from '../copy-check.mjs';
import { aiCliches } from '../ai-style.mjs';

const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/**
 * @param {object} r
 * @param {object} r.item   matéria do corpus ({ id, niche, needs, source_text, title })
 * @param {object|null} r.out  { title, excerpt, content, blocos } do modelo (null = falhou)
 * @param {object|null} r.plan planSurface(...) do motor
 * @param {object} r.call   { tokens_in, tokens_out, usd, ms, ok, error }
 */
export function scoreRun({ item, out, plan, call }) {
  if (!out) return { id: item.id, niche: item.niche, falhou: true, erro: call?.error || 'falhou', ...cost(call) };
  const blocks = plan?.surface ? splitContent(withSurface('', plan.surface)).blocks : [];
  const base = { id: item.id, niche: item.niche, title: out.title, excerpt: out.excerpt, html: out.content, blocks, source: item.source_text || '', needs: item.needs };
  const art = scoreArticle(base);
  const vis = scoreItem(base);
  const proposed = Array.isArray(out.blocos) ? out.blocos.length : 0;
  return {
    id: item.id, niche: item.niche, falhou: false,
    ok: art.ok, dims: art.dims, eligible: vis.eligible, adequado: art.dims.visual, valid: art.valid,
    inventados: art.invented, duplicado: art.duplicated, desnecessario: vis.unnecessary,
    copia: isCopy(`${out.title} ${out.content}`, item.source_text || ''),
    cliches: aiCliches(out.content || '').length,
    propostos: proposed, componentes: plan?.componentes || [], fallbacks: plan?.fallbacks || [], rejeitados: plan?.rejeitados || [],
    ...cost(call),
  };
}

const cost = (c = {}) => ({ tokens: (c.tokens_in || 0) + (c.tokens_out || 0), usd: c.usd || 0, ms: c.ms || 0 });

/** Resumo por modelo (e modo de prompt), com denominadores. */
export function summarize(rows) {
  const done = rows.filter((r) => !r.falhou);
  const el = done.filter((r) => r.eligible);
  return {
    materias: rows.length,
    falhas: { n: rows.length - done.length, pct: pct(rows.length - done.length, rows.length) },
    aprovadas: pct(done.filter((r) => r.ok).length, done.length),
    narrativa: pct(done.filter((r) => r.dims.narrativa).length, done.length),
    adequacao_visual_elegiveis: { ok: el.filter((r) => r.adequado).length, de: el.length, pct: pct(el.filter((r) => r.adequado).length, el.length) },
    cobertura_visual_elegiveis: pct(el.filter((r) => r.componentes.length > 0).length, el.length),
    validade: pct(done.filter((r) => r.valid).length, done.length),
    fatos_inventados: done.reduce((a, r) => a + r.inventados, 0),
    duplicacoes: done.filter((r) => r.duplicado).length,
    desnecessarios: done.filter((r) => r.desnecessario).length,
    copia_da_fonte: pct(done.filter((r) => r.copia).length, done.length),
    uso_fallback: pct(done.filter((r) => r.fallbacks.length > 0).length, done.length),
    rejeitados_por_materia: Math.round(avg(done.map((r) => r.rejeitados.length)) * 100) / 100,
    tokens_por_materia: Math.round(avg(rows.map((r) => r.tokens))),
    usd_por_materia: Number(avg(rows.map((r) => r.usd)).toFixed(6)),
    latencia_media_s: Math.round(avg(rows.map((r) => r.ms)) / 100) / 10,
  };
}

// Metas da diretriz (só valem com corpus >= 100). Devolve as que falharam.
export const TARGETS = { adequacao_visual_elegiveis: 95, validade: 100, fatos_inventados: 0, duplicacoes: 0 };
export function missedTargets(s) {
  const miss = [];
  if ((s.adequacao_visual_elegiveis.pct ?? 0) < TARGETS.adequacao_visual_elegiveis) miss.push('adequacao_visual_elegiveis');
  if ((s.validade ?? 0) < TARGETS.validade) miss.push('validade');
  if (s.fatos_inventados > 0) miss.push('fatos_inventados');
  if (s.duplicacoes > 0) miss.push('duplicacoes');
  return miss;
}
