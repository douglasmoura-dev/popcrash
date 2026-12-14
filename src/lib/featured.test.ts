import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankFeatured, topTopics, type TrendPost } from './featured.ts';

const NOW = Date.parse('2026-12-14T12:00:00Z');
const h = (n: number) => new Date(NOW - n * 36e5).toISOString();
const post = (id: number, title: string, tags: string[], hours: number): TrendPost => ({ id, title, tags, created_at: h(hours) });

test('rankFeatured: repercussão sobe a matéria', () => {
  const posts = [
    post(1, 'Matéria solta', ['Outro'], 1.5),
    post(2, 'GTA 6 ganha data', ['GTA 6', 'Rockstar'], 3),
    post(3, 'Rockstar fala de GTA 6', ['GTA 6'], 4),
  ];
  const r = rankFeatured(posts, { now: NOW, limit: 2 });
  assert.equal(r.length, 2);
  assert.equal(r[0].post.id, 2);
  assert.equal(r[0].buzz, 1);
});

test('rankFeatured: recência pesa quando não há repercussão', () => {
  const r = rankFeatured([post(1, 'a', [], 10), post(2, 'b', [], 1)], { now: NOW });
  assert.deepEqual(r.map((x) => x.post.id), [2, 1]);
});

test('topTopics junta tags pelo slug e exige 2+ matérias', () => {
  const t = topTopics([
    post(1, 'x', ['Pokémon', 'Nintendo'], 1),
    post(2, 'y', ['pokemon'], 1),
    post(3, 'z', ['Nintendo', 'Nintendo'], 1),
    post(4, 'w', ['Sony'], 1),
  ]);
  assert.deepEqual(t.map((x) => [x.slug, x.count]), [['nintendo', 2], ['pokemon', 2]]);
});
