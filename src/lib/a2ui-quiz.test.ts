import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks } from '../../scripts/a2ui.mjs';

const src = 'Hades II chega em 25 de setembro para PC e Switch. A Supergiant vendeu 1 milhão de cópias. O estúdio fica em San Francisco.';

test('#81 resposta certa precisa estar numa frase sobre a pergunta', () => {
  const [b] = validBlocks([{ component: 'Quiz', perguntas: [
    { pergunta: 'Quantas cópias Hades II vendeu?', opcoes: ['1 milhão', '3 milhões'], correta: 0 },
    { pergunta: 'Em que plataforma Hades II é exclusivo?', opcoes: ['San Francisco', 'Xbox'], correta: 0 },
  ] }], src);
  assert.equal(b.perguntas.length, 1);
  assert.equal(b.perguntas[0].opcoes[b.perguntas[0].correta], '1 milhão');
});

test('#81 opção repetida não desloca a resposta certa', () => {
  const [b] = validBlocks([{ component: 'Quiz', perguntas: [
    { pergunta: 'Para quais plataformas Hades II chega?', opcoes: ['Xbox', 'Xbox', 'PC e Switch'], correta: 2 },
  ] }], src);
  assert.deepEqual(b.perguntas[0].opcoes, ['Xbox', 'PC e Switch']);
  assert.equal(b.perguntas[0].correta, 1);
});
