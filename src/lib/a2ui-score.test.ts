import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scoreItem, aggregate, checkTargets, regressions, detectNeeds, duplicated } from '../../scripts/evals/a2ui-score.mjs';

const corpus = JSON.parse(readFileSync(new URL('../../scripts/evals/corpus.json', import.meta.url), 'utf8'));

test('detecção de necessidade visual bate com a anotação do corpus', () => {
  for (const item of corpus) assert.deepEqual([...detectNeeds(item)].sort(), [...item.needs].sort(), item.id);
});

test('corpus de referência bate as metas e cada caso ruim é pego', () => {
  const good = corpus.filter((i: any) => !i.ruim);
  const { total, por_nicho } = aggregate(good.map(scoreItem));
  assert.deepEqual(Object.values(checkTargets(total)), [true, true, true, true]);
  assert.deepEqual(Object.keys(por_nicho).sort(), ['cultura_pop', 'filmes', 'games', 'tech_ai']);
  for (const bad of corpus.filter((i: any) => i.ruim)) {
    const s = scoreItem(bad);
    assert.ok(!s.correct || s.unsupported > 0 || s.duplicated || !s.valid, bad.id);
  }
});

test('visual desnecessário, duplicação, bloco inválido e regressão', () => {
  const plain = { niche: 'games', title: 'Jogo novo sai hoje', html: '<p>Sai hoje.</p>' };
  assert.equal(scoreItem({ ...plain, blocks: [{ component: 'Destaques', itens: ['a', 'b'] }] }).unnecessary, true);
  assert.equal(duplicated([{ component: 'Destaques', itens: ['mesma coisa', 'mesma coisa'] }], ''), true);
  assert.equal(scoreItem({ ...plain, blocks: [{ component: 'Inventado', x: 1 }] }).valid, false);
  const total = aggregate([scoreItem({ ...plain, blocks: [] })]).total;
  assert.deepEqual(regressions({ ...total, validade: { ok: 1, de: 2, pct: 50 } }, { ...total, validade: { ok: 2, de: 2, pct: 100 } }), ['validade 100% -> 50%']);
});
