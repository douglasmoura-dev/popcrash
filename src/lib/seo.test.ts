import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clip, jsonLd, xmlEscape } from './seo.ts';

test('clip corta em palavra', () => {
  assert.equal(clip('abc def ghi', 50), 'abc def ghi');
  assert.equal(clip('abcdef ghijkl mnopq', 15), 'abcdef ghijkl…');
});

test('jsonLd não deixa fechar o script', () => {
  assert.ok(!jsonLd({ a: '</script><x>' }).__html.includes('<'));
});

test('xmlEscape', () => {
  assert.equal(xmlEscape(`a&b<c>"d'`), 'a&amp;b&lt;c&gt;&quot;d&apos;');
});
