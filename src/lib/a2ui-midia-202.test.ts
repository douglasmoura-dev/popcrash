import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, surfaceBlocks, withImages, aplicarImagens } from '../../scripts/a2ui.mjs';
import { embedIds, withEmbeds } from '../../scripts/embeds.mjs';
import { selectComponents } from '../../scripts/prompts.mjs';

// #202 mídia audiovisual: capítulos do trailer, panorama, quadrinhos, áudio e 3D.
const asset = (nome: string, w = 1920, h = 1080, extra: Record<string, unknown> = {}) => ({ url: `https://img.popcrash.com.br/v/${nome}.webp`, width: w, height: h, credit: 'Divulgação', license: 'press kit', rights: 'press_kit', sourcePage: 'https://www.popcrash.com.br/', ...extra });

test('#202 Cenas com Trailer ganham o videoId (capítulos); sem Trailer ou da IA, não', () => {
  const src = 'O trailer mostra o clã das cinzas aos 0:32 e Varang atacando a vila aos 1:05.';
  const cenas = { component: 'Cenas', itens: [{ tempo: '0:32', descricao: 'Trailer mostra o clã das cinzas' }, { tempo: '1:05', descricao: 'Varang atacando a vila' }], videoId: 'aaaaaaaaaaa' };
  const s = buildSurface([{ component: 'Trailer', videoId: 'nb_fFj_0rq8', titulo: 'Trailer' }, cenas], src)!;
  assert.equal(s.createSurface.components.find((c: any) => c.component === 'Cenas').videoId, undefined);
  const b = surfaceBlocks(aplicarImagens(s, () => null)).find((x: any) => x.component === 'Cenas');
  assert.equal(b.videoId, 'nb_fFj_0rq8');
  const sem = surfaceBlocks(aplicarImagens(buildSurface([cenas], src)!, () => null));
  assert.equal(sem[0].videoId, undefined);
});

test('#202 Panorama: só imagem 1,9:1 ou mais; enquadramento wide', async () => {
  const src = 'O Santiago Bernabéu tem teto retrátil e telão de 360 graus.';
  const p = { component: 'Panorama', figura: { pedido: { entidade: 'Santiago Bernabéu', enquadramento: 'scene' } }, legenda: 'O estádio tem teto retrátil e telão de 360 graus' };
  const s = buildSurface([p], src)!;
  const pedidos: any[] = [];
  const ok = await withImages(s, async (req: any) => { pedidos.push(req); return asset('b360', 4096, 2048); });
  assert.equal(pedidos[0].framing, 'wide');
  assert.equal(surfaceBlocks(ok)[0].figura.width, 4096);
  assert.deepEqual(surfaceBlocks(await withImages(s, async () => asset('b', 1920, 1080))), []);
});

test('#202 Quadrinhos: N páginas da biblioteca, só licenciadas, equivalentes e distintas', async () => {
  const src = 'O mangá Chainsaw Man ganhou prévia oficial de quatro páginas.';
  const q = { component: 'Quadrinhos', obra: 'Chainsaw Man', figura: { pedido: { entidade: 'Chainsaw Man', tipo: 'anime', quantidade: 9 } } };
  const s = buildSurface([q], src)!;
  assert.equal(s.createSurface.components[1].figura.pedido.quantidade, 6);
  let pedido: any;
  const r = await withImages(s, async (req: any) => { pedido = req; return [asset('p1', 1000, 1500), asset('p2', 1000, 1500), asset('p1', 1000, 1500), asset('capa'), asset('p3', 1000, 1500, { rights: 'unknown' })]; });
  assert.equal(pedido.count, 6);
  assert.equal(pedido.purpose, 'gallery');
  const [b] = surfaceBlocks(r);
  assert.deepEqual(b.paginas.map((p: any) => p.url.split('/').pop()), ['p1.webp', 'p2.webp']);
  assert.equal(b.figura, undefined);
  assert.deepEqual(surfaceBlocks(await withImages(s, async () => [asset('p1', 1000, 1500)])), []);
  assert.equal(buildSurface([{ ...q, obra: 'One Piece' }], src), null, 'obra fora da fonte');
});

test('#202 embeds: só Spotify e Sketchfab citados na fonte, com oEmbed oficial', async () => {
  const html = '<iframe src="https://open.spotify.com/embed/track/4rOoJ6Egrf8K2IrywzwOMk"></iframe> <a href="https:\\/\\/sketchfab.com\\/3d-models\\/vagalume-0123456789abcdef0123456789abcdef">3D</a> <a href="https://open.spotify.com/track/4rOoJ6Egrf8K2IrywzwOMk">x</a>';
  const ids = embedIds(html);
  assert.deepEqual(ids.spotify, [{ tipo: 'track', id: '4rOoJ6Egrf8K2IrywzwOMk' }]);
  assert.deepEqual(ids.sketchfab, ['0123456789abcdef0123456789abcdef']);
  const urls: string[] = [];
  const fetchFn = async (u: string) => {
    urls.push(u);
    const body = u.includes('spotify') ? { title: 'Through the Valley (feat. Ashley Johnson)', provider_name: 'Spotify', thumbnail_url: 'https://i.scdn.co/image/abc' } : { title: 'Vagalume', author_name: 'HBO', thumbnail_url: 'https://evil.example/x.jpg' };
    return { ok: true, json: async () => body } as Response;
  };
  const base = buildSurface([{ component: 'Destaques', itens: ['Um ponto', 'Outro ponto'] }])!;
  const s = await withEmbeds(base, html, fetchFn as typeof fetch, '<p>A faixa Through the Valley voltou.</p>');
  const blocks = surfaceBlocks(s);
  const audio = blocks.find((b: any) => b.component === 'Audio');
  const modelo = blocks.find((b: any) => b.component === 'Modelo3D');
  assert.equal(audio.midia, '4rOoJ6Egrf8K2IrywzwOMk');
  assert.equal(audio.capa, 'https://i.scdn.co/image/abc');
  assert.equal(modelo.autor, 'HBO');
  assert.equal(modelo.capa, undefined, 'capa fora do host do provedor não entra');
  assert.ok(urls.every((u) => u.startsWith('https://open.spotify.com/oembed') || u.startsWith('https://sketchfab.com/oembed')));
  // oEmbed fora do ar: nada entra.
  assert.equal(await withEmbeds(base, html, (async () => ({ ok: false })) as unknown as typeof fetch), base);
  assert.equal(await withEmbeds(base, '<p>sem link</p>'), base);
});

test('Spotify: podcast, playlist, link fora do corpo ou música não citada ficam de fora (22/12)', async () => {
  const id = '084hQAwpMi4PcidWPsO2fY';
  const responde = (title: string) => (async () => ({ ok: true, json: async () => ({ title }) })) as unknown as typeof fetch;
  const base = buildSurface([{ component: 'Destaques', itens: ['Um ponto', 'Outro ponto'] }])!;
  const link = (tipo: string) => `<a href="https://open.spotify.com/${tipo}/${id}">x</a>`;
  const texto = '<p>O fim da espiadinha chegou.</p>';
  for (const tipo of ['show', 'episode', 'playlist']) {
    assert.equal(await withEmbeds(base, `<article>${link(tipo)}</article>`, responde('O fim da espiadinha'), texto), base, tipo);
    assert.equal(buildSurface([{ component: 'Audio', provedor: 'spotify', tipo, midia: id, titulo: 'O fim da espiadinha' }]), null, `${tipo} já gravado não aparece`);
  }
  assert.equal(await withEmbeds(base, `<article><p>oi</p></article><footer>${link('track')}</footer>`, responde('O fim da espiadinha'), texto), base, 'rodapé');
  assert.equal(await withEmbeds(base, `<article>${link('track')}</article>`, responde('Outra música'), texto), base, 'não citada');
  const s = await withEmbeds(base, `<article>${link('track')}</article>`, responde('O Fim da Espiadinha - Remastered'), texto);
  assert.ok(surfaceBlocks(s).some((b: any) => b.component === 'Audio' && b.midia === id));
});

test('#202 Audio e Modelo3D só do código: id inválido cai; IA não propõe (fora do prompt)', () => {
  assert.equal(buildSurface([{ component: 'Audio', provedor: 'spotify', tipo: 'track', midia: 'curto' }]), null);
  assert.equal(buildSurface([{ component: 'Modelo3D', provedor: 'outro', midia: '0123456789abcdef0123456789abcdef' }]), null);
  const nomes = selectComponents({ niche: 'filmes', text: 'podcast 3d', mode: 'completo' });
  assert.ok(!nomes.includes('Audio') && !nomes.includes('Modelo3D'));
  assert.ok(selectComponents({ niche: 'animes', text: 'o mangá ganhou prévia', mode: 'dinamico' }).includes('Quadrinhos'));
  assert.ok(selectComponents({ niche: 'cultura_pop', text: 'o estádio tem telão de 360 graus', mode: 'dinamico' }).includes('Panorama'));
});
