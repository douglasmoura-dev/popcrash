// Confere todas as fontes do fill-news sem gravar nada: node scripts/fontes-check.mjs
// Mostra, por fonte, o endereço que respondeu e quantos itens vieram, ou o motivo de cada falha.
import { DEFAULT_FEEDS, validFeeds, loadSource } from './fontes.mjs';
import { fetchPublic, pageText } from './fonte.mjs';

const parseFeed = (xml) => (xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [])
  .map((b) => ({ title: (b.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '' }));
const loadPage = async (url) => {
  const res = await fetchPublic(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return [{ link: url, text: pageText(await res.text()) }];
};

const feeds = validFeeds(process.env.FEEDS ? JSON.parse(process.env.FEEDS) : DEFAULT_FEEDS);
let ok = 0;
for (const feed of feeds) {
  try {
    const { items, via } = await loadSource(feed, { fetchFeed: fetchPublic, parseFeed, loadPage, log: () => {} });
    ok++;
    console.log(`OK   ${feed.url}${via !== feed.url ? ` (via ${via})` : ''}: ${items.length} item(ns)`);
  } catch (e) {
    console.log(`FALHA ${feed.url}: ${e.message.slice(0, 600)}`);
  }
}
console.log(`[fontes] ${ok}/${feeds.length} respondendo`);
