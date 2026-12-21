import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_FEEDS, validFeeds, loadSource, articleLinks, feedLinkIn } from './fontes.mjs';

const RSS = '<rss><channel><item><title>A</title><link>https://x.com.br/a</link></item></channel></rss>';
const resp = (status, body = '') => ({ ok: status < 400, status, text: async () => body });
const parseFeed = (xml) => (xml.match(/<item>/g) || []).map(() => ({ title: 'A' }));
const deps = (map, extra = {}) => ({
  fetchFeed: async (u) => { if (map[u] instanceof Error) throw map[u]; return map[u] || resp(404); },
  parseFeed, loadPage: async (u) => [{ title: u, link: u, text: 'x'.repeat(400) }], log: () => {}, ...extra,
});

test('fonte que responde usa o endereço configurado', async () => {
  const r = await loadSource({ url: 'https://x.com.br/rss' }, deps({ 'https://x.com.br/rss': resp(200, RSS) }));
  assert.equal(r.via, 'https://x.com.br/rss');
  assert.equal(r.items.length, 1);
});

test('404 cai no endereço alternativo', async () => {
  const r = await loadSource({ url: 'https://x.com.br/rss', alt: ['https://x.com.br/feed'] }, deps({ 'https://x.com.br/feed': resp(200, RSS) }));
  assert.equal(r.via, 'https://x.com.br/feed');
});

test('erro de TLS vira motivo no log e tenta o próximo', async () => {
  const tls = Object.assign(new Error('fetch failed'), { cause: { code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' } });
  const r = await loadSource({ url: 'https://www.x.com.br/rss', alt: ['https://x.com.br/rss'] },
    deps({ 'https://www.x.com.br/rss': tls, 'https://x.com.br/rss': resp(200, RSS) }));
  assert.equal(r.via, 'https://x.com.br/rss');
  await assert.rejects(loadSource({ url: 'https://www.x.com.br/rss' }, deps({ 'https://www.x.com.br/rss': tls })), /UNABLE_TO_VERIFY_LEAF_SIGNATURE/);
});

test('RSS anunciado na home é usado', async () => {
  const home = '<link rel="alternate" type="application/rss+xml" href="/novo.xml">';
  const r = await loadSource({ url: 'https://x.com.br/rss' }, deps({ 'https://x.com.br/': resp(200, home), 'https://x.com.br/novo.xml': resp(200, RSS) }));
  assert.equal(r.via, 'https://x.com.br/novo.xml');
});

test('sem RSS, usa a lista de matérias da página', async () => {
  const html = '<a href="/filmes/noticias/trailer-novo-do-filme-sai-hoje">x</a><a href="/tag/marvel-filmes-series-hoje">t</a>'
    + '<a href="https://outro.com/a-b-c-d-e">o</a><a href="/sobre">s</a>';
  const r = await loadSource({ url: 'https://x.com.br/rss', listing: 'https://x.com.br/' }, deps({ 'https://x.com.br/': resp(200, html) }));
  assert.equal(r.via, 'https://x.com.br/');
  assert.deepEqual(r.items.map((i) => i.link), ['https://x.com.br/filmes/noticias/trailer-novo-do-filme-sai-hoje']);
});

test('articleLinks só pega slug de matéria do mesmo site, sem repetir', () => {
  const html = '<a href="/a/um-dois-tres-quatro?utm=1">1</a><a href="/a/um-dois-tres-quatro/">2</a><a href="/autor/fulano-de-tal-silva">3</a>';
  assert.deepEqual(articleLinks(html, 'https://x.com.br/'), ['https://x.com.br/a/um-dois-tres-quatro']);
});

test('feedLinkIn resolve href relativo e ignora link sem alternate', () => {
  assert.equal(feedLinkIn('<link rel="stylesheet" href="/a.css"><link rel="alternate" type="application/atom+xml" href="feed.xml">', 'https://x.com.br/s/'), 'https://x.com.br/s/feed.xml');
  assert.equal(feedLinkIn('<p>nada</p>', 'https://x.com.br/'), null);
});

test('validFeeds barra http, IP, Cinema com Rapadura e limpa alt/listing inválidos', () => {
  const out = validFeeds([
    { niche: 'filmes', url: 'https://cinemacomrapadura.com.br/feed' },
    { niche: 'games', url: 'http://x.com.br/rss' },
    { niche: 'games', url: 'https://127.0.0.1/rss' },
    { niche: 'games', url: 'https://x.com.br/rss', alt: ['http://x.com.br/feed', 'https://x.com.br/feed'], listing: 'https://localhost/' },
  ], () => {});
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].alt, ['https://x.com.br/feed']);
  assert.equal(out[0].listing, undefined);
});

test('lista padrão: sem Cinema com Rapadura, sem URL repetida, Omelete e Jovem Nerd com reserva', () => {
  const urls = DEFAULT_FEEDS.map((f) => f.url);
  assert.equal(new Set(urls).size, urls.length);
  assert.ok(!urls.some((u) => /cinemacomrapadura/.test(u)));
  assert.equal(validFeeds(DEFAULT_FEEDS, () => {}).length, DEFAULT_FEEDS.length);
  for (const host of ['omelete', 'jovemnerd']) assert.ok(DEFAULT_FEEDS.find((f) => f.url.includes(host))?.listing);
  assert.ok(DEFAULT_FEEDS.some((f) => f.official && /playstation/.test(f.url)));
});
