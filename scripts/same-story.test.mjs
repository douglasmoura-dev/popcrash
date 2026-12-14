import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSameStory, nearDuplicates } from './same-story.mjs';

const JUDAS = 'Judas ganha trailer de gameplay e janela de lançamento para 2027';

test('título igual é repetida sem perguntar ao modelo', async () => {
  const ask = async () => { throw new Error('não devia perguntar'); };
  assert.equal(await findSameStory(JUDAS, ['Outra coisa qualquer aqui', JUDAS], ask), JUDAS);
});

test('título parecido ainda vai para o modelo', async () => {
  let asked = false;
  const ask = async () => { asked = true; return 'NAO'; };
  assert.equal(await findSameStory('Judas ganha trailer de gameplay', [JUDAS], ask), null);
  assert.ok(asked);
});

test('nearDuplicates mantém a mais antiga', () => {
  const rows = [
    { id: 2, title: JUDAS, created_at: '2026-12-12T12:00:00Z' },
    { id: 1, title: JUDAS, created_at: '2026-12-12T10:00:00Z' },
    { id: 3, title: 'GTA 6 vence Jogo do Ano no The Game Awards', created_at: '2026-12-12T11:00:00Z' },
  ];
  const pairs = nearDuplicates(rows);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].keep.id, 1);
  assert.equal(pairs[0].dupe.id, 2);
});
