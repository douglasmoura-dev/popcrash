import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creditFromContent } from './cover-credit.ts';

test('crédito no fim do texto', () => {
  assert.deepEqual(creditFromContent('<p>x</p><p><em>Imagem: TMDB / Divulgação Netflix, material de divulgação</em></p>'), { credit: 'TMDB / Divulgação Netflix', license: 'material de divulgação' });
  assert.deepEqual(creditFromContent('<p>x</p><p><em>Imagem: Fulano, Ciclano</em></p>'), { credit: 'Fulano, Ciclano', license: '' });
  assert.deepEqual(creditFromContent('<p>x</p>'), { credit: '', license: '' });
});
