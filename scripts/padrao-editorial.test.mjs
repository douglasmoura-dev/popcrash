import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkarRelacionadas, fontePrimaria, comFontePrimaria, contextoPrompt, pendenciasEditoriais, anchorOpen } from './padrao-editorial.mjs';
import { decide, parseJudge } from './approve-agent.mjs';
import { inline } from './article-doc.mjs';

const rel = [{ slug: 'gta-6-adiado', title: 'GTA 6 adiado', excerpt: 'x' }, { slug: 'gta-5-vendas', title: 'GTA 5', excerpt: 'y' }];

test('[[N|âncora]] vira link interno só para matéria do contexto', () => {
  assert.equal(linkarRelacionadas('<p>Como no [[1|adiamento anterior]], o jogo.</p>', rel), '<p>Como no <a href="/posts/gta-6-adiado">adiamento anterior</a>, o jogo.</p>');
  assert.equal(linkarRelacionadas('<p>Ver [[7|outra]] e [[x]]</p>', rel), '<p>Ver outra e x</p>');
  // mesma matéria só uma vez
  assert.equal(linkarRelacionadas('[[1|a]] [[1|b]]', rel), '<a href="/posts/gta-6-adiado">a</a> b');
  assert.equal(linkarRelacionadas('[[1|a]]', [{ slug: '../x' }]), 'a');
});

test('fonte primária: só https de host oficial, fora o site da fonte', () => {
  const html = '<p><a href="https://twitter.com/x">t</a> <a href="http://blog.playstation.com/a">h</a> <a href="https://blog.playstation.com/2026/12/18/x/?a=1&amp;b=2">PS Blog</a></p>';
  assert.equal(fontePrimaria(html, 'https://www.theenemy.com.br/x'), 'https://blog.playstation.com/2026/12/18/x/?a=1&b=2');
  assert.equal(fontePrimaria('<a href="https://news.xbox.com/x">x</a>', 'https://news.xbox.com/y'), null);
  assert.equal(fontePrimaria('<a href="https://evilplaystation.com/x">x</a>', ''), null);
  assert.equal(comFontePrimaria('<p>a</p>', 'https://news.xbox.com/a?b=1&c="2"'), '<p>a</p><p>Fonte primária: <a href="https://news.xbox.com/a?b=1&amp;c=&quot;2&quot;">news.xbox.com</a></p>');
  assert.equal(comFontePrimaria('<p>a</p>', 'https://evil.com'), '<p>a</p>');
});

test('contexto do prompt é texto puro numerado', () => {
  const p = contextoPrompt([{ title: '<b>GTA</b> [[x]]', excerpt: 'ok', created_at: '2026-12-01T00:00:00Z' }]);
  assert.match(p, /\[1\] 2026-12-01 GTA x: ok/);
  assert.equal(contextoPrompt([]), '');
});

test('links no inline do documento: só href permitido', () => {
  assert.equal(inline('ver <a href="/posts/abc-1" onclick="x">isto</a>'), 'ver <a href="/posts/abc-1">isto</a>');
  assert.equal(inline('ver <a href="javascript:x">isto</a>'), 'ver isto</a>');
  assert.equal(anchorOpen('<a href="https://x.com/a b">'), null);
});

test('padrão editorial: publica sem pendência, segura com pendência', () => {
  const post = { title: 'GTA 6 ganha trailer novo com data de lançamento', cover_url: 'https://img/x.jpg', source_url: 'https://f', content: '<p>' + 'a'.repeat(700) + '</p>' };
  assert.deepEqual(pendenciasEditoriais(post), []);
  assert.deepEqual(pendenciasEditoriais({ ...post, cover_url: '' }), ['capa sem foto real']);
  const pend = { decisao: 'pendente', valido: true, confianca: 0.5 };
  assert.equal(decide(pend, { genericCover: false }), 'approve');
  assert.equal(decide(pend, { genericCover: false, pendencias: ['capa sem foto real'] }), 'keep');
  assert.equal(decide({ decisao: 'reprovar', valido: true, confianca: 0.6 }, { genericCover: false }), 'keep');
  assert.equal(decide(parseJudge('lixo'), { genericCover: false }), 'keep');
  assert.equal(decide(pend, { genericCover: false, injected: true }), 'keep');
});
