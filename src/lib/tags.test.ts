import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkTerms, tagSlug, uniqueTags } from './tags.ts';

test('tagSlug normaliza acentos, caixa e pontuação', () => {
  assert.equal(tagSlug('Pedro Pascal'), 'pedro-pascal');
  assert.equal(tagSlug('Warner Bros. Discovery'), 'warner-bros-discovery');
  assert.equal(tagSlug('Pokémon Legends: Z-A'), 'pokemon-legends-z-a');
  assert.equal(tagSlug('  São Paulo  '), 'sao-paulo');
});

test('uniqueTags remove vazias e repetidas pelo slug', () => {
  assert.deepEqual(uniqueTags(['Nintendo', 'nintendo', '', 'x', 'Sony']), ['Nintendo', 'Sony']);
  assert.deepEqual(uniqueTags(null), []);
});

test('linkTerms liga só a primeira ocorrência, palavra inteira', () => {
  const used = new Set<string>();
  const links = [{ term: 'Sony', href: '/tema/sony' }, { term: 'Pedro Pascal', href: '/tema/pedro-pascal' }];
  const a = linkTerms('A Sonyx não. A sony e Pedro Pascal fecharam; Sony confirmou.', links, used);
  assert.deepEqual(a, [
    'A Sonyx não. A ',
    { text: 'sony', href: '/tema/sony' },
    ' e ',
    { text: 'Pedro Pascal', href: '/tema/pedro-pascal' },
    ' fecharam; Sony confirmou.',
  ]);
  assert.deepEqual(linkTerms('Sony de novo', links, used), ['Sony de novo']);
});

test('linkTerms prefere o termo maior', () => {
  const out = linkTerms('A Warner Bros. Discovery anunciou', [{ term: 'Warner', href: '/tema/warner' }, { term: 'Warner Bros. Discovery', href: '/tema/wbd' }], new Set());
  assert.deepEqual(out, ['A ', { text: 'Warner Bros. Discovery', href: '/tema/wbd' }, ' anunciou']);
});
