import test from 'node:test';
import assert from 'node:assert/strict';
import { capaValida } from './capa-valida.mjs';

test('capaValida aceita https e recusa o resto', () => {
  assert.equal(capaValida('https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/X.jpg/1280px-X.jpg'), true);
  assert.equal(capaValida('http://upload.wikimedia.org/x.jpg'), false);
  assert.equal(capaValida('https://user:pw@host.com/x.jpg'), false);
  assert.equal(capaValida('https://host.com/a b.jpg'), false);
  assert.equal(capaValida('javascript:alert(1)'), false);
  assert.equal(capaValida(undefined), false);
  assert.equal(capaValida('https://localhost/x.jpg'), false);
});
