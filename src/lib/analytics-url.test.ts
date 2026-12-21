import test from 'node:test';
import assert from 'node:assert/strict';
import { urlParaAnalytics } from './analytics-url.ts';

test('página pública vai sem query nem hash', () => {
  assert.equal(urlParaAnalytics('https://www.popcrash.com.br/posts/x?token=abc#y'), 'https://www.popcrash.com.br/posts/x');
  assert.equal(urlParaAnalytics('https://www.popcrash.com.br/busca?q=meu+nome'), 'https://www.popcrash.com.br/busca');
});

test('backoffice e /admin não contam', () => {
  assert.equal(urlParaAnalytics('https://backoffice.popcrash.com.br/posts/1'), null);
  assert.equal(urlParaAnalytics('https://www.popcrash.com.br/admin'), null);
  assert.equal(urlParaAnalytics('https://www.popcrash.com.br/admin/login'), null);
  assert.equal(urlParaAnalytics('https://www.popcrash.com.br/administracao'), 'https://www.popcrash.com.br/administracao');
});

test('URL inválida não é enviada', () => assert.equal(urlParaAnalytics('nada'), null));
