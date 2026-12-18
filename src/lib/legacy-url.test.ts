import { test } from 'node:test';
import assert from 'node:assert/strict';
import { legacyPostSlug, NICHE_ALIASES } from './legacy-url.ts';

test('slug solto e com data viram o slug', () => {
  assert.equal(legacyPostSlug(['steam-replay-2026']), 'steam-replay-2026');
  assert.equal(legacyPostSlug(['2026', '12', '15', 'steam-replay-2026']), 'steam-replay-2026');
});

test('categoria antiga + slug vira o slug', () => {
  assert.equal(legacyPostSlug(['games', 'gta-6-vence']), 'gta-6-vence');
  assert.equal(legacyPostSlug(['autor', 'redacao-popcrash']), null);
});

test('caminhos que não são matéria ficam de fora', () => {
  assert.equal(legacyPostSlug(['2026', '12', 'steam']), null);
  assert.equal(legacyPostSlug(['a', 'b']), null);
  assert.equal(legacyPostSlug(['wp-login.php']), null);
  assert.equal(legacyPostSlug(['ab']), null);
  assert.equal(legacyPostSlug(['%E0%A4%A']), null);
});

test('cinema vai para filmes', () => {
  assert.equal(NICHE_ALIASES.cinema, 'filmes');
});

test('legacyPostSlug aceita o formato Blogger /AAAA/MM/<slug>.html', () => {
  assert.equal(legacyPostSlug(['2026', '12', 'gta-6-ganha-trailer.html']), 'gta-6-ganha-trailer');
  assert.equal(legacyPostSlug(['2026', '12', '15', 'gta-6-ganha-trailer.html']), 'gta-6-ganha-trailer');
  assert.equal(legacyPostSlug(['gta-6-ganha-trailer.html']), 'gta-6-ganha-trailer');
  assert.equal(legacyPostSlug(['2026', 'ab', 'gta-6-ganha-trailer.html']), null);
  assert.equal(legacyPostSlug(['2026', '12', '.html']), null);
});
