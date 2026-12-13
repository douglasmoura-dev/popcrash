import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withDoc, fromLegacy } from '../../scripts/article-doc.mjs';
import { articleBody, sectionId, wordCount } from './article-body.ts';
import { articleLd } from './article-seo.ts';

// Fixture rotulada (não é matéria real).
const LEGADO = '<p>Primeiro parágrafo da matéria.</p><h2>Contexto</h2><p>Segundo parágrafo com mais texto.</p><p>Terceiro.</p>';
const COM_DOC = withDoc(LEGADO, fromLegacy(LEGADO, { title: 'Fixture' }));

test('renderiza o documento quando gravado e o legado quando não há documento', () => {
  assert.equal(articleBody(COM_DOC, {}).kind, 'documento');
  assert.equal(articleBody(LEGADO, {}).kind, 'legado');
  assert.equal(articleBody(`${LEGADO}<!--pcdoc:corrompido-->`, {}).kind, 'legado');
});

test('GJ_KILL=1 no site força o legado (rollback)', () => {
  assert.equal(articleBody(COM_DOC, { GJ_KILL: '1' }).kind, 'legado');
});

test('documento renderizado tem o mesmo título de seção que o legado (headings coerentes)', () => {
  const b = articleBody(COM_DOC, {});
  assert.equal(b.kind, 'documento');
  if (b.kind === 'documento') assert.ok(b.doc.secoes.some((s: any) => s.titulo === 'Contexto'));
});

test('wordCount igual no documento e no legado, e entra no NewsArticle', () => {
  assert.equal(wordCount(COM_DOC), wordCount(LEGADO));
  assert.equal(wordCount(LEGADO), 11);
  const [article] = articleLd({ slug: 'x', title: 'X', content: COM_DOC, created_at: '2026-12-13T00:00:00Z' }, null)['@graph'] as any[];
  assert.equal(article.wordCount, 11);
});

test('id de seção estável e sem acento', () => {
  assert.equal(sectionId('O que muda em Pharloom?', 1), 's2-o-que-muda-em-pharloom');
});

test('entradas malformadas caem no legado sem erro', () => {
  for (const c of ['', '<!--pcdoc:-->', '<!--pcdoc:e30-->', '<p>x</p><!--pcdoc:bnVsbA-->', null as unknown as string, 42 as unknown as string]) {
    assert.equal(articleBody(c, {}).kind, 'legado');
  }
});
