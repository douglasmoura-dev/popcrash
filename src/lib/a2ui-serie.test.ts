import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks } from '../../scripts/a2ui.mjs';

const src = 'Avatar 3 fez US$ 120 milhões no primeiro fim de semana, US$ 80 milhões no segundo fim de semana e US$ 45 milhões no terceiro fim de semana, segundo a Comscore.';

test('#79 Série: cada valor ligado ao seu período, unidade e fonte da notícia', () => {
  const [b] = validBlocks([{ component: 'Serie', titulo: 'Bilheteria nos EUA', unidade: 'milhões', fonte: 'Comscore', pontos: [
    { rotulo: 'primeiro fim de semana', valor: 120 }, { rotulo: 'segundo fim de semana', valor: 80 }, { rotulo: 'terceiro fim de semana', valor: 45 },
  ] }], src);
  assert.deepEqual(b.pontos.map((p: any) => p.valor), [120, 80, 45]);
  assert.equal(b.unidade, 'milhões');
  assert.equal(b.fonte, 'Comscore');
});

test('#79 Série: valor trocado de período ou fonte inventada caem', () => {
  const out = validBlocks([{ component: 'Serie', unidade: 'bilhões', fonte: 'Box Office Mojo', pontos: [
    { rotulo: 'primeiro fim de semana', valor: 80 }, { rotulo: 'segundo fim de semana', valor: 80 }, { rotulo: 'terceiro fim de semana', valor: 45 },
  ] }], src);
  assert.equal(out.length, 0);
  const [b] = validBlocks([{ component: 'Serie', unidade: 'bilhões', fonte: 'Box Office Mojo', pontos: [
    { rotulo: 'primeiro fim de semana', valor: 120 }, { rotulo: 'segundo fim de semana', valor: 80 }, { rotulo: 'terceiro fim de semana', valor: 45 },
  ] }], src);
  assert.equal(b.unidade, '');
  assert.ok(!b.fonte);
});
