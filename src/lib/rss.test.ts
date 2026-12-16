import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rssFeed } from './rss.ts';

const post = {
  slug: 'jogo-novo', title: 'Jogo <novo> & "bom"', excerpt: 'Resumo da matéria.', cover_url: 'https://img.popcrash.com.br/a.jpg',
  niche: 'games', created_at: '2026-12-16T12:00:00Z',
};

test('rssFeed gera item com link www, guid, data RFC-822, imagem e escape', () => {
  const xml = rssFeed([post]);
  assert.match(xml, /<rss version="2.0"/);
  assert.match(xml, /<link>https:\/\/www\.popcrash\.com\.br\/posts\/jogo-novo<\/link>/);
  assert.match(xml, /<guid isPermaLink="true">https:\/\/www\.popcrash\.com\.br\/posts\/jogo-novo<\/guid>/);
  assert.match(xml, /<pubDate>Wed, 16 Dec 2026 12:00:00 GMT<\/pubDate>/);
  assert.match(xml, /<media:content url="https:\/\/img\.popcrash\.com\.br\/a\.jpg" medium="image" type="image\/jpeg" \/>/);
  assert.match(xml, /Jogo &lt;novo&gt; &amp; &quot;bom&quot;/);
  assert.match(xml, /<language>pt-BR<\/language>/);
});

test('rssFeed sem capa não põe media:content', () => {
  assert.doesNotMatch(rssFeed([{ ...post, cover_url: null }]), /media:content/);
});
