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

const HALO = 'Xbox e Skydance confirmam filme de Halo e série de Warcraft';
const HALO2 = 'Skydance amplia parceria com Xbox para filme de Halo e série de Warcraft';

test('mesmo fato com outro verbo é repetida sem perguntar ao modelo', async () => {
  const ask = async () => { throw new Error('não devia perguntar'); };
  assert.equal(await findSameStory(HALO2, [HALO], ask), HALO);
  assert.equal(await findSameStory(HALO, [HALO2], ask), HALO2);
});

test('fato diferente do mesmo jogo não é barrado sem o modelo', async () => {
  const ask = async () => 'NAO';
  assert.equal(await findSameStory('Filme de Halo ganha data de estreia nos cinemas', [HALO], ask), null);
});

test('modelo fora do ar: candidata forte conta como repetida', async () => {
  const ask = async () => { throw new Error('503'); };
  const t = 'Halo vira filme da Skydance com Xbox';
  assert.equal(await findSameStory(t, ['Outra notícia sobre Zelda', 'Skydance e Xbox fazem filme de Halo'], ask), 'Skydance e Xbox fazem filme de Halo');
});

test('candidata mais parecida entra mesmo depois de 8 fracas', async () => {
  let prompt = '';
  const ask = async (p) => { prompt = p; return 'NAO'; };
  const fracas = Array.from({ length: 10 }, (_, i) => `Halo Infinite recebe atualização ${i} com mapas`);
  await findSameStory('Halo recebe filme oficial', [...fracas, 'Halo recebe filme oficial da Skydance'], ask);
  assert.match(prompt, /filme oficial da Skydance/);
});

test('nearDuplicates pega mesmo fato com outro verbo', () => {
  const pairs = nearDuplicates([
    { id: 1, title: HALO, created_at: '2026-12-19T10:00:00Z' },
    { id: 2, title: HALO2, created_at: '2026-12-19T11:00:00Z' },
  ]);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].dupe.id, 2);
});
