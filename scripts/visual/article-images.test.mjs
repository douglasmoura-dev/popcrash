import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, withSurface } from '../a2ui.mjs';
import { articleImages, storyPhotos } from './article-images.mjs';
import { withArticleTarget } from './pipeline.mjs';

const img = (n, host = 'https://image.tmdb.org/t/p/w780') => ({ url: `${host}/abc${n}.jpg`, alt: `Cena de Avengers: Doomsday (${n})`, credito: 'Avengers: Doomsday / TMDB', licenca: 'Divulgação', pagina: 'https://www.themoviedb.org/movie/1003596' });
const content = (blocks) => withSurface('<p>texto</p>', buildSurface(blocks, 'Avengers: Doomsday estreia em 16 de dezembro de 2026, com direção dos Irmãos Russo.'));
const ficha = { component: 'FichaTitulo', nome: 'Avengers: Doomsday', tipo: 'filme', estreia: '16 de dezembro de 2026', direcao: 'Irmãos Russo' };

test('imagens da Galeria viram candidatas (w1280, fonte, crédito, nome da ficha no título)', () => {
  const c = content([ficha, { component: 'Galeria', titulo: 'Imagens de Avengers: Doomsday', imagens: [img(1), img(2), img(3)] }]);
  const { entity, candidates } = articleImages(c);
  assert.deepEqual(entity, { name: 'Avengers: Doomsday', kind: 'film' });
  assert.equal(candidates.length, 3);
  assert.equal(candidates[0].url, 'https://image.tmdb.org/t/p/w1280/abc1.jpg');
  assert.equal(candidates[0].source, 'tmdb');
  assert.equal(candidates[0].credit, 'Avengers: Doomsday / TMDB');
  assert.match(candidates[0].title, /^Avengers: Doomsday — /);
});

test('sem ficha ou sem galeria: nada muda', () => {
  assert.deepEqual(articleImages('<p>só texto</p>'), { entity: null, candidates: [] });
  const t = { main: [{ name: 'X', kind: 'film' }], extra: [] };
  assert.equal(withArticleTarget(t, { content: '<p>só texto</p>' }), t);
  assert.equal(articleImages(content([ficha])).candidates.length, 0);
});

test('assunto da ficha vira o 1º alvo, com as imagens da matéria e sem repetir o assunto', () => {
  const c = content([ficha, { component: 'Galeria', titulo: 'Imagens', imagens: [img(1), img(2), img(3)] }]);
  const t = withArticleTarget({ main: [{ name: 'avengers: doomsday', kind: 'film' }, { name: 'Robert Downey Jr.', kind: 'person' }], extra: [{ name: 'Avengers: Doomsday', kind: 'film' }] }, { content: c });
  assert.equal(t.main[0].name, 'Avengers: Doomsday');
  assert.equal(t.main[0].adapters[0].name, 'materia');
  assert.deepEqual(t.main.slice(1).map((x) => x.name), ['Robert Downey Jr.']);
  assert.equal(t.extra.length, 0);
});

test('número da foto no alt ("(2)") não vira sequência: identidade pelo texto bate com a ficha', async () => {
  const { identityByText } = await import('./validate.mjs');
  const c = content([ficha, { component: 'Galeria', titulo: 'Imagens', imagens: [img(1), img(2)] }]);
  const { entity, candidates } = articleImages(c);
  for (const cand of candidates) assert.equal(identityByText(entity, cand), 'match');
});

test('sem ficha: imagens da matéria entram com o alt (identidade fica com o validador) e a capa atual com crédito também', () => {
  const c = content([{ component: 'Galeria', titulo: 'Imagens', imagens: [img(1), img(2)] }]);
  const current = { url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Foto.jpg', credit: 'Fulano / Wikimedia Commons', license: 'CC BY-SA 4.0', sourcePage: 'https://commons.wikimedia.org/wiki/File:Foto.jpg' };
  const { entity, candidates } = articleImages(c, { current });
  assert.equal(entity, null);
  assert.deepEqual(candidates.map((x) => x.source), ['tmdb', 'tmdb', 'commons']);
  assert.equal(candidates[0].title, 'Cena de Avengers: Doomsday');
  assert.equal(candidates[2].credit, current.credit);
  // Capa montada no R2 não volta como candidata.
  assert.equal(articleImages('<p>x</p>', { current: { ...current, url: 'https://img.popcrash.com.br/capas/x.jpg' } }).candidates.length, 0);
});

test('sem ficha: a foto da matéria vai para o 1º assunto (1 foto) e só mais 1 assunto cabe na capa', () => {
  const c = content([{ component: 'Galeria', titulo: 'Imagens', imagens: [img(1), img(2)] }]);
  const t = withArticleTarget({ main: [{ name: 'Avengers: Doomsday', kind: 'film' }, { name: 'Robert Downey Jr.', kind: 'person' }, { name: 'Chris Evans', kind: 'person' }], extra: [] }, { content: c });
  assert.equal(t.main[0].name, 'Avengers: Doomsday');
  assert.equal(t.main[0].take, 1);
  assert.deepEqual(t.main.map((x) => x.name), ['Avengers: Doomsday', 'Robert Downey Jr.']);
  const so = withArticleTarget({ main: [], extra: [] }, { content: c, title: 'Avengers: Doomsday ganha trailer' });
  assert.equal(so.main[0].name, 'Avengers: Doomsday ganha trailer');
  assert.equal(so.main[0].take, 1);
});

const agenteComGaleria = async (queries) => {
  const { agentCover } = await import('./pipeline.mjs');
  const { verdict } = await import('./contracts.mjs');
  const okV = async (cand, r, { bytes }) => verdict({ identity: { pass: true, method: 'rule', score: 1 }, rights: { pass: true, method: 'rule' } }, { phash: bytes.toString('hex').padEnd(16, '0').slice(0, 16), width: 1920, height: 1080 });
  const c = content([ficha, { component: 'Galeria', titulo: 'Imagens', imagens: [img(1), img(2), img(3)] }]);
  let urls = null;
  const { candidate } = await import('./contracts.mjs');
  const other = { name: 'outra', search: async (_q, req) => (req.entity.name === 'Robert Downey Jr.' ? [candidate({ url: 'https://image.tmdb.org/t/p/w1280/rdj98765432.jpg', source: 'tmdb', title: 'Robert Downey Jr.', credit: 'TMDB', license: 'Divulgação', sourcePage: 'https://www.themoviedb.org/person/3223' })] : []) };
  const r = await agentCover(queries, { title: 'Avengers: Doomsday', content: c }, 'filmes', {
    validate: okV, fetchImage: async (u) => Buffer.from(u.match(/(\d+)\.jpg/)[1].padStart(8, '0')), adapters: [other],
  }, { compose: async (u) => { urls = u; return 'https://img.popcrash.com.br/m/2.jpg'; }, credit: () => ({ cover_credit: 'TMDB' }) });
  return { r, urls };
};

test('agente: com foto da matéria, a capa é só a foto da matéria (sem juntar 3 cenas)', async () => {
  const { r, urls } = await agenteComGaleria([]);
  assert.equal(urls, null);
  assert.equal(r.cover.cover_url, 'https://image.tmdb.org/t/p/w1280/abc1.jpg');
});

test('agente: 2 assuntos em destaque = no máximo 2 fotos (foto da matéria + o outro assunto)', async () => {
  const { urls } = await agenteComGaleria(['Avengers: Doomsday', 'Robert Downey Jr.', 'Chris Evans']);
  assert.equal(urls.length, 2);
  assert.equal(urls[0], 'https://image.tmdb.org/t/p/w1280/abc1.jpg');
});

test('capa múltipla completa com fotos da matéria, sem repetir e sem banco de imagens', () => {
  const c = content([ficha, { component: 'Galeria', titulo: 'Imagens', imagens: [img(1), img(2), img(3, 'https://images.pexels.com/photos')] }]);
  const out = storyPhotos(c, [{ cover_url: 'https://image.tmdb.org/t/p/w1280/abc1.jpg' }]);
  assert.deepEqual(out.map((x) => x.cover_url), ['https://image.tmdb.org/t/p/w1280/abc2.jpg']);
  assert.equal(out[0].cover_credit, 'Avengers: Doomsday / TMDB');
  assert.deepEqual(storyPhotos(null), []);
});

test('fotos da fonte copiadas pro R2 (fonte/) entram como candidatas, com a página da reportagem', () => {
  const f = { url: `https://img.popcrash.com.br/fonte/${'a'.repeat(24)}.webp`, alt: 'Cena do trailer', credito: 'Rockstar via Polygon', licenca: 'Divulgação' };
  const c = content([{ component: 'Galeria', titulo: 'Imagens da reportagem', imagens: [f, { ...f, url: 'https://img.popcrash.com.br/capas/x.webp' }] }]);
  const { candidates } = articleImages(c, { sourcePage: 'https://www.polygon.com/gta-6' });
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].source, 'fonte');
  assert.equal(candidates[0].sourcePage, 'https://www.polygon.com/gta-6');
  assert.equal(candidates[0].rights, 'press_kit');
});
