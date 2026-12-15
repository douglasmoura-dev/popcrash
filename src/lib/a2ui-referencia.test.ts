import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, surfaceBlocks, leaves } from '../../scripts/a2ui.mjs';
import { withReferencias, frasesComNota, valorNaFrase, jsonLimitado } from '../../scripts/referencia.mjs';

// Trecho no formato do parse da Wikipedia (frase, nota de rodapé, lista de notas).
const WIKI = '<p>Within 24 hours of its release, the game generated $800 million in worldwide revenue.<sup class="reference"><a href="#cite_note-rev-1">[1]</a></sup> It was praised.<sup class="reference"><a href="#cite_note-x-2">[2]</a></sup></p>'
  + '<ol class="references"><li id="cite_note-rev-1"><span>Take-Two Interactive. "GTA V generates $800 million in day one". <a rel="nofollow" class="external text" href="https://www.take2games.com/ir/news/gta-v-day-one">take2games.com</a></span></li>'
  + '<li id="cite_note-x-2"><a class="external text" href="https://example.com/r">r</a></li></ol>';
const busca = async (titulo: string, lang?: string) => (titulo === 'Grand Theft Auto V' && lang === 'en' ? { html: WIKI, pagina: 'https://en.wikipedia.org/wiki/Grand_Theft_Auto_V' } : null);
const content = '<p>GTA 6 atinge 60 milhões de cópias em 21 dias.</p><p>A Take-Two divulgou 32,5 milhões de cópias em pré-venda e US$ 3,79 bilhões de receita no primeiro dia. GTA 5 levou três dias para atingir US$ 1 bilhão.</p>';
const surface = () => buildSurface([
  { component: 'Secao', filhos: [
    { component: 'Barras', titulo: 'Quanto tempo até US$ 1 bilhão', unidade: 'dias', itens: [{ rotulo: 'GTA 6', valor: 1 }, { rotulo: 'GTA 5', valor: 3 }] },
    { component: 'Numeros', itens: [{ valor: '32,5 milhões', rotulo: 'cópias em pré-venda' }, { valor: 'US$ 3,79 bilhões', rotulo: 'receita no primeiro dia' }] },
  ] },
]);

test('frase da referência com nota de rodapé: veículo e link da nota', () => {
  const [f] = frasesComNota(WIKI);
  assert.match(f.frase, /\$800 million/);
  assert.equal(f.nota.url, 'https://www.take2games.com/ir/news/gta-v-day-one');
  assert.equal(valorNaFrase(f.frase, 'moeda'), 8e8);
  assert.equal(valorNaFrase('It made $800 million and $1 billion', 'moeda'), null);
});

test('duas quantias na frase: vale a do trecho com a métrica', () => {
  const ref = /\b(first day|twenty-four hours|primeiro dia)\b/i;
  const f = 'The game earned US$800 million in its first day and US$1 billion in its first three days.';
  assert.equal(valorNaFrase(f, 'moeda', ref), 8e8);
  assert.equal(valorNaFrase('Na primeira semana fez US$ 1 bilhão, e no primeiro dia US$ 800 milhões', 'moeda', ref), 8e8);
  assert.equal(valorNaFrase('It made between $800 million to $1 billion in its first day', 'moeda', ref), null);
  assert.equal(valorNaFrase('It made $800 million and $1 billion', 'moeda', ref), null);
});

test('post 308: card de receita do 1º dia vira barras GTA 6 x GTA 5 com a fonte citada', async () => {
  const out = await withReferencias(surface(), { content }, busca);
  const fs = leaves(surfaceBlocks(out)) as any[];
  const g = fs.find((b) => b.component === 'Barras' && /Receita/.test(b.titulo));
  assert.ok(g, JSON.stringify(fs.map((b) => b.component)));
  assert.deepEqual(g.itens.map((i: any) => [i.rotulo, i.texto]), [['GTA 6', 'US$ 3,79 bilhões'], ['GTA 5', 'US$ 800 milhões']]);
  assert.equal(g.itens[1].referencia.url, 'https://www.take2games.com/ir/news/gta-v-day-one');
  assert.match(g.itens[1].referencia.fonte, /Take-Two Interactive, via Wikipedia/);
  // O card de pré-venda fica (a referência não tem o número dele).
  const n = fs.find((b) => b.component === 'Numeros');
  assert.deepEqual(n.itens.map((i: any) => i.rotulo), ['cópias em pré-venda']);
});

test('sem referência com o número, a superfície fica igual', async () => {
  const s = surface();
  assert.equal(await withReferencias(s, { content }, async () => null), s);
});

test('referência da IA nunca passa na geração (com fonte)', () => {
  const s = buildSurface([{ component: 'Barras', titulo: 'X', itens: [{ rotulo: 'PS5', valor: 57, referencia: { url: 'https://x.com', fonte: 'X' }, texto: 'inventado' }, { rotulo: 'Switch', valor: 36 }] }], 'Segundo a Circana, o PS5 teve 57 milhões e o Switch 36 milhões.');
  const [b] = leaves(surfaceBlocks(s!)) as any[];
  assert.equal(b.itens[0].referencia, undefined);
  assert.equal(b.itens[0].texto, undefined);
});

test('resposta acima do teto de bytes não é lida', async () => {
  assert.deepEqual(await jsonLimitado(new Response('{"a":1}')), { a: 1 });
  assert.equal(await jsonLimitado(new Response(JSON.stringify({ x: 'y'.repeat(200) })), 100), null);
  assert.equal(await jsonLimitado(new Response('{}', { headers: { 'content-length': '999999999' } })), null);
});

test('frase da Wikipedia escrita por extenso ("Within twenty-four hours") conta como primeiro dia', async () => {
  const html = WIKI.replace('Within 24 hours', 'Within twenty-four hours');
  const out = await withReferencias(surface(), { content }, async (t: string, l?: string) => (t === 'Grand Theft Auto V' && l === 'en' ? { html, pagina: 'x' } : null));
  const g = (leaves(surfaceBlocks(out)) as any[]).find((b) => b.component === 'Barras' && /Receita/.test(b.titulo));
  assert.equal(g?.itens[1].texto, 'US$ 800 milhões');
});
