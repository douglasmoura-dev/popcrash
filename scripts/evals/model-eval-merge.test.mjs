import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeBatches } from './model-eval-merge.mjs';

const fail = (id) => ({ id, niche: 'games', falhou: true, erro: 'x', tokens: 0, usd: 0, ms: 0 });
const line = (prompt, offset, linhas) => `ruído antes #MODEL_EVAL_ROWS ${JSON.stringify({ modelo: 'nvidia:m', tier: 'free', prompt, offset, linhas })}`;

test('junta lotes por modelo e prompt, sem contar a mesma matéria duas vezes', () => {
  const log = [
    line('dinamico', 0, [fail(1), fail(2)]),
    'linha qualquer',
    line('dinamico', 2, [fail(3)]),
    line('dinamico', 2, [fail(3)]), // lote repetido
    line('completo', 0, [fail(1)]),
    '#MODEL_EVAL_ROWS {quebrado',
  ].join('\n');
  const r = mergeBatches(log);
  const din = r.find((g) => g.prompt === 'dinamico');
  assert.equal(r.length, 2);
  assert.equal(din.resumo.materias, 3);
  assert.equal(din.resumo.falhas.n, 3);
  assert.equal(r.find((g) => g.prompt === 'completo').resumo.materias, 1);
});
