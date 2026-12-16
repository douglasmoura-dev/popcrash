import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, surfaceBlocks, validBlocks } from '../../scripts/a2ui.mjs';
import { withGallery, titulosDoTexto, pareceTitulo, semTitulosRuins } from '../../scripts/gallery.mjs';

const shot = (i: number) => ({ url: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1/ss_${i}.1920x1080.jpg`, alt: `Cena (${i})`, credito: 'Hades II / Steam', licenca: 'Divulgação', pagina: 'https://store.steampowered.com/app/1/' });
const ficha = { component: 'FichaJogo', nome: 'Hades II', plataformas: ['PC'] };
const destaques = { component: 'Destaques', itens: ['a', 'b'] };

test('#77 galeria do jogo vem da Steam, com crédito e página', async () => {
  const s = buildSurface([ficha, destaques]);
  const out = await withGallery(s, { steam: async () => [1, 2, 3].map(shot), tmdb: async () => { throw new Error('não'); } });
  const g = surfaceBlocks(out).find((b: any) => b.component === 'Galeria');
  assert.equal(g.imagens.length, 3);
  assert.equal(g.imagens[0].pagina, 'https://store.steampowered.com/app/1/');
  assert.equal(g.titulo, 'Imagens de Hades II');
});

test('#77 sem ficha, com poucas imagens ou com erro, sem galeria', async () => {
  const none = async () => [];
  const d = buildSurface([destaques]);
  assert.equal(await withGallery(d, { steam: async () => [1, 2, 3].map(shot), tmdb: none }), d);
  const s = buildSurface([ficha]);
  assert.equal(await withGallery(s, { steam: async () => [shot(1), shot(2)], tmdb: none }), s);
  assert.equal(await withGallery(s, { steam: async () => { throw new Error('x'); }, tmdb: none }), s);
});

test('#77 imagem de host fora da lista sai da galeria', () => {
  const [g] = validBlocks([{ component: 'Galeria', imagens: [shot(1), shot(2), { ...shot(3), url: 'https://evil.example/a.jpg' }] }]);
  assert.deepEqual(g.imagens.map((i: any) => i.url), [shot(1).url, shot(2).url]);
});

test('#77 página estranha é removida, mas a imagem fica', () => {
  const [g] = validBlocks([{ component: 'Galeria', imagens: [shot(1), { ...shot(2), pagina: 'https://evil.example/' }] }]);
  assert.deepEqual(g.imagens.map((i: any) => i.url), [shot(1).url, shot(2).url]);
  assert.equal(g.imagens[0].pagina, shot(1).pagina);
  assert.equal(g.imagens[1].pagina, undefined);
});

test('#77 página de crédito: só https Steam/TMDB, sem usuário, query ou fragmento', () => {
  const pag = (pagina: string) => validBlocks([{ component: 'Galeria', imagens: [{ ...shot(1), pagina }, shot(2)] }])[0].imagens[0].pagina;
  assert.equal(pag('https://www.themoviedb.org/movie/123'), 'https://www.themoviedb.org/movie/123');
  assert.equal(pag('https://store.steampowered.com/app/1/?utm=x'), undefined);
  assert.equal(pag('https://user@store.steampowered.com/app/1/'), undefined);
  assert.equal(pag('http://store.steampowered.com/app/1/'), undefined);
  assert.equal(pag('https://www.themoviedb.org/person/1#x'), undefined);
});

// 14/12: matéria de vários filmes/séries ganha uma imagem oficial de cada título em negrito, com o nome na legenda.
const capa = (t: string) => ({ url: `https://image.tmdb.org/t/p/w780/${t.replace(/\W/g, '')}.jpg`, alt: `Imagem de ${t}`, legenda: t, credito: `${t} / TMDB`, licenca: 'Divulgação', pagina: 'https://www.themoviedb.org/tv/1' });
const html = '<p>A Netflix estreia <strong>Ray Gunn</strong>, <strong>Terra Descansada</strong>, <strong>Quiztopia</strong> e <strong>Título Sem Imagem</strong>.</p>';

test('galeria de vários títulos: uma imagem por título, troca a galeria de um título só', async () => {
  const titulo = { component: 'FichaTitulo', nome: 'Ray Gunn' };
  const umTitulo = { component: 'Galeria', titulo: 'Imagens de Ray Gunn', imagens: [1, 2, 3].map((i) => ({ ...capa('Ray Gunn'), url: `https://image.tmdb.org/t/p/w780/rg${i}.jpg` })), apos: 2 };
  const s = buildSurface([titulo, umTitulo]);
  const busca = async (t: string) => (t === 'Título Sem Imagem' ? null : capa(t));
  const out = await withGallery(s, { titulo: busca }, { content: html, niche: 'filmes' });
  const g = surfaceBlocks(out).find((b: any) => b.component === 'Galeria');
  assert.deepEqual(g.imagens.map((i: any) => i.legenda), ['Ray Gunn', 'Terra Descansada', 'Quiztopia']);
  assert.equal(g.apos, 2);
  // Games não usa a galeria de títulos; com menos de 3 achados, fica a de antes.
  assert.equal(await withGallery(s, { titulo: busca }, { content: html, niche: 'games' }), s);
  assert.equal(await withGallery(s, { titulo: async () => null }, { content: html, niche: 'filmes' }), s);
});

test('negrito de data, plataforma ou valor não vira título (Maui de Moana com legenda "5 de janeiro")', () => {
  const html = '<p>A temporada estreia em <strong>5 de janeiro</strong>. No Brasil, está no <strong>Disney+</strong> e na <strong>sexta-feira</strong> chega <strong>The Bear</strong>, com <strong>US$ 3 milhões</strong>.</p>';
  assert.deepEqual(titulosDoTexto(html), ['The Bear']);
  for (const t of ['5 de janeiro', '1º de março de 2026', 'Netflix', 'Prime Video', 'HBO Max', 'Apple TV+', 'dezembro', '40%']) assert.equal(pareceTitulo(t), false, t);
  for (const t of ['Moana 2', 'Stranger Things 5', 'Star Wars: Andor', 'Percy Jackson e os Olimpianos']) assert.equal(pareceTitulo(t), true, t);
});

test('REFAZER: Trailer/Galeria/Ilustracao antigos de negrito que não é título saem', () => {
  const yt = (id: string, legenda: string) => ({ url: `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`, alt: 'x', legenda, credito: 'Divulgação / canal', licenca: 'Divulgação', pagina: `https://youtu.be/${id}` });
  const blocks = [
    { component: 'Trailer', videoId: 'a', outros: [{ videoId: 'b', rotulo: '5 de janeiro' }, { videoId: 'c', rotulo: 'Uma Mente Excepcional' }] },
    { component: 'Galeria', imagens: [yt('b', '5 de janeiro'), yt('d', 'Disney+'), yt('c', 'Uma Mente Excepcional'), shot(1)] },
    { component: 'Ilustracao', imagem: yt('b', '5 de janeiro'), legenda: '5 de janeiro' },
    { component: 'Ilustracao', imagem: yt('c', 'Uma Mente Excepcional'), legenda: 'Uma Mente Excepcional' },
  ];
  const out = semTitulosRuins(blocks as never) as Array<Record<string, any>>;
  assert.deepEqual(out[0].outros.map((o: { rotulo: string }) => o.rotulo), ['Uma Mente Excepcional']);
  assert.deepEqual(out[1].imagens.map((i: { legenda?: string }) => i.legenda), ['Uma Mente Excepcional', undefined]);
  assert.equal(out.filter((b) => b.component === 'Ilustracao').length, 1);
  const soRuins = semTitulosRuins([{ component: 'Galeria', imagens: [yt('b', '5 de janeiro'), yt('d', 'Disney+'), yt('c', 'Uma Mente')] }] as never);
  assert.equal(soRuins.length, 0);
});
