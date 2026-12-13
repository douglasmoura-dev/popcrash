import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreRun, summarize, missedTargets } from './model-score.mjs';

const item = { id: '1', niche: 'filmes', needs: [], source_text: 'O filme estreia em julho nos cinemas brasileiros, segundo a Warner.' };
const out = { title: 'Novo filme da Warner estreia em julho nos cinemas do Brasil', excerpt: 'x'.repeat(80), content: '<p>A Warner confirmou a estreia para julho.</p>', blocos: [] };

test('falha do modelo conta na taxa de falhas e no custo', () => {
  const rows = [scoreRun({ item, out: null, plan: null, call: { tokens_in: 100, tokens_out: 0, usd: 0.001, ms: 2000, error: 'HTTP 429' } }),
    scoreRun({ item, out, plan: { surface: null, componentes: [], fallbacks: [], rejeitados: [] }, call: { tokens_in: 1000, tokens_out: 500, usd: 0, ms: 4000 } })];
  const s = summarize(rows);
  assert.equal(s.falhas.n, 1);
  assert.equal(s.falhas.pct, 50);
  assert.equal(s.tokens_por_materia, 800);
  assert.equal(s.latencia_media_s, 3);
  assert.equal(s.desnecessarios, 0);
  assert.equal(s.uso_fallback, 0);
});

test('metas: sem elegíveis a adequação não passa; inventado conta', () => {
  const s = summarize([scoreRun({ item, out, plan: null, call: {} })]);
  assert.ok(missedTargets(s).includes('adequacao_visual_elegiveis'));
});
