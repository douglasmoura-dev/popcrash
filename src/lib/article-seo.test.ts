import { test } from 'node:test';
import assert from 'node:assert/strict';
import { articleLd, describe, foiAtualizada, modifiedAt } from './article-seo.ts';
import { jsonLd } from './seo.ts';

const post = {
  slug: 'embracer-ea-ubisoft', title: 'Embracer, EA e Ubisoft lideram lista de publishers que sumiram em 2026',
  excerpt: 'Levantamento mostra quem lançou menos jogos.', content: '<p>Texto <strong>da</strong> matéria.</p><!--a2ui:xyz-->',
  niche: 'games', created_at: '2026-12-12T10:00:00Z', cover_url: 'https://img.popcrash.com.br/triplas/a.jpg', tags: ['Embracer', 'EA'],
};

test('NewsArticle tem os campos do Google Notícias e bate com os metadados', () => {
  const [article, crumbs] = articleLd(post, 'https://fonte.com/x')['@graph'] as Record<string, any>[];
  assert.equal(article['@type'], 'NewsArticle');
  assert.equal(article.headline, post.title);
  assert.equal(article.description, describe(post));
  assert.deepEqual(article.image, [post.cover_url]);
  assert.equal(article.inLanguage, 'pt-BR');
  assert.match(article.mainEntityOfPage, /\/posts\/embracer-ea-ubisoft$/);
  assert.ok(article.datePublished && article.publisher && article.author);
  assert.equal(crumbs['@type'], 'BreadcrumbList');
  assert.equal(crumbs.itemListElement.at(-1).name, post.title);
});

test('descrição vem do texto sem HTML nem marcador A2UI quando não há resumo', () => {
  const d = describe({ ...post, excerpt: '', meta_description: '' });
  assert.equal(d, 'Texto da matéria.');
});

test('headline longo é cortado em 110 e JSON-LD não fecha a tag script', () => {
  const long = { ...post, title: `${'palavra '.repeat(30)}</script>` };
  const [article] = articleLd(long, null)['@graph'] as Record<string, any>[];
  assert.ok(article.headline.length <= 110);
  assert.ok(!jsonLd(articleLd(long, null)).__html.includes('</script>'));
});

test('dateModified nunca fica antes de datePublished (aprovação regrava created_at)', () => {
  const aprovado = { ...post, created_at: '2026-12-14T02:27:53Z', updated_at: '2026-12-14T00:16:43Z' };
  const [article] = articleLd(aprovado, null)['@graph'] as Record<string, any>[];
  assert.equal(article.dateModified, article.datePublished);
  const editado = { ...post, updated_at: '2026-12-13T08:00:00Z' };
  assert.equal(modifiedAt(editado), new Date('2026-12-13T08:00:00Z').toISOString());
  assert.equal(modifiedAt({ ...post, updated_at: null }), new Date(post.created_at).toISOString());
});

test('URLs absolutas usam o host final (www), sem redirect', () => {
  const [article] = articleLd(post, null)['@graph'] as Record<string, any>[];
  assert.match(article.mainEntityOfPage, /^https:\/\/www\.popcrash\.com\.br\/posts\//);
});

test('atualizado só aparece com mudança 1 h depois da publicação', () => {
  const base = { created_at: '2026-12-13T08:00:00Z' };
  assert.equal(foiAtualizada({ ...base, updated_at: '2026-12-13T08:30:00Z' }), false);
  assert.equal(foiAtualizada({ ...base, updated_at: '2026-12-13T10:00:00Z' }), true);
  assert.equal(foiAtualizada({ ...base, updated_at: null }), false);
});
