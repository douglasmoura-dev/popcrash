import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isCopy, copiedShare, copiedExcerpts, hasLongCopy } from './copy-check.mjs';

const fonte = 'A Nintendo anunciou nesta terça-feira que o novo Zelda chega ao Switch 2 em março, de acordo com a empresa. '
  + 'O jogo terá dublagem em português e custará R$ 399 nas lojas brasileiras a partir do dia 10.';

test('expressões comuns do português não contam como cópia', () => {
  const reescrita = 'De acordo com a empresa, a partir do dia 10 o Zelda inédito estará nas prateleiras por R$ 399, já com vozes em português.';
  assert.equal(isCopy(reescrita, fonte), false);
});

test('frase da fonte repetida continua sendo cópia', () => {
  const reescrita = 'O jogo terá dublagem em português e custará R$ 399 nas lojas brasileiras. A Nintendo confirmou o lançamento para março.';
  assert.equal(isCopy(reescrita, fonte), true);
  assert.equal(hasLongCopy(reescrita, fonte), true);
});

test('citação curta entre aspas não conta', () => {
  const src = 'O diretor disse: "este é o maior mundo aberto que a equipe já construiu em toda a história do estúdio".';
  const rw = 'Segundo o diretor, "este é o maior mundo aberto que a equipe já construiu em toda a história do estúdio". O lançamento é em março.';
  assert.equal(isCopy(rw, src), false);
});

test('copiedExcerpts devolve os trechos emendados', () => {
  const reescrita = 'Em março, o jogo terá dublagem em português e custará R$ 399 nas lojas brasileiras, diz a Nintendo.';
  const trechos = copiedExcerpts(reescrita, fonte);
  assert.equal(trechos.length, 1);
  assert.match(trechos[0], /dublagem em portugues e custara r 399 nas lojas brasileiras/);
  assert.ok(copiedShare(reescrita, fonte) > 0.08);
});

test('texto gigante é cortado no teto de tamanho', () => {
  const enorme = 'palavra '.repeat(200_000);
  const t = Date.now();
  assert.equal(typeof copiedShare(enorme, enorme), 'number');
  assert.ok(Date.now() - t < 5000);
});
