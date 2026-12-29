import { test } from 'node:test';
import assert from 'node:assert/strict';
import { temNoBrasil } from './onde-brasil.ts';

test('temNoBrasil: serviços e canais que funcionam aqui, com variação de escrita', () => {
  for (const s of ['Netflix', 'Crunchyroll', 'Disney+', 'Disney Plus', 'PRIME VIDEO', 'HBO  Max', 'Globoplay', 'YouTube', 'Netflix Brasil', 'Crunchyroll (Brasil)']) assert.equal(temNoBrasil(s), true, s);
});

test('temNoBrasil: canal ou serviço de fora, nome parecido e vazio não entram', () => {
  for (const s of ['AT-X', 'TV Tokyo', 'Tokyo MX', 'Hulu', 'Peacock', 'Netflix Japão', 'Disney+ Hotstar', '']) assert.equal(temNoBrasil(s), false, s);
});

test('temNoBrasil: cinema só quando a matéria diz que é no Brasil', () => {
  for (const s of ['cinemas japoneses', 'cinemas', 'cinema nos Estados Unidos']) assert.equal(temNoBrasil(s), false, s);
  assert.equal(temNoBrasil('cinemas brasileiros'), true);
  assert.equal(temNoBrasil('Cinemas do Brasil'), true);
  assert.equal(temNoBrasil('cinemas', 'Brasil'), true);
  assert.equal(temNoBrasil('cinemas', 'mundial'), false);
});

test('temNoBrasil: a região citada manda', () => {
  assert.equal(temNoBrasil('Netflix', 'Japão'), false);
  assert.equal(temNoBrasil('Netflix', 'Estados Unidos'), false);
  for (const r of ['Brasil', 'América Latina', 'mundial', '']) assert.equal(temNoBrasil('Netflix', r), true, r);
});
