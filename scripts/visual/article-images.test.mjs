import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, withSurface } from '../a2ui.mjs';
import { articleImages } from './article-images.mjs';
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
