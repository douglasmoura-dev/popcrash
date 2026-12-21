import { test } from 'node:test';
import assert from 'node:assert/strict';
import { animesAnilist, buscaSeries, dataAnilist, serieTmdb } from './lancamentos-series.ts';

const J = { hoje: '2026-12-21', fim: '2027-03-21' };

test('serieTmdb: estreia ou 1º episódio de temporada nova, com a plataforma', () => {
  const s = serieTmdb({ id: 5, name: 'Série X', networks: [{ name: 'ABC' }], 'watch/providers': { results: { BR: { flatrate: [{ provider_name: 'Netflix' }] } } }, next_episode_to_air: { air_date: '2027-01-10', season_number: 2, episode_number: 1 } }, J);
  assert.deepEqual([s?.nome, s?.iso, s?.onde], ['Série X: 2ª temporada', '2027-01-10', ['Netflix']]);
  const br = { 'watch/providers': { results: { BR: { flatrate: [{ provider_name: 'Max' }] } } } };
  assert.equal(serieTmdb({ id: 5, name: 'Só nos EUA', next_episode_to_air: { air_date: '2027-01-10', season_number: 1, episode_number: 1 } }, J), null);
  assert.equal(serieTmdb({ ...br, id: 5, name: 'Nova', next_episode_to_air: { air_date: '2027-01-10', season_number: 1, episode_number: 1 } }, J)?.nome, 'Nova');
  assert.equal(serieTmdb({ id: 5, name: 'Meio', next_episode_to_air: { air_date: '2027-01-10', season_number: 2, episode_number: 4 } }, J), null);
  assert.equal(serieTmdb({ id: 5, name: 'Longe', next_episode_to_air: { air_date: '2027-09-10', season_number: 2, episode_number: 1 } }, J), null);
  assert.equal(serieTmdb({ id: 5, name: 'Sem' }, J), null);
});

test('buscaSeries: discover com streaming no BR e detalhe de cada série', async () => {
  const urls: string[] = [];
  const get = async (url: string) => {
    urls.push(url);
    if (url.includes('/discover/tv')) return { results: [{ id: 1 }, { id: 2 }] };
    if (url.includes('/tv/1?')) return { id: 1, name: 'A', 'watch/providers': { results: { BR: { flatrate: [{ provider_name: 'Max' }] } } }, next_episode_to_air: { air_date: '2027-02-01', season_number: 3, episode_number: 1 } };
    throw new Error('404');
  };
  const r = await buscaSeries(J.hoje, J.fim, { chave: 'k', get });
  assert.deepEqual(r.map((s) => s.nome), ['A: 3ª temporada']);
  assert.ok(urls[0].includes('watch_region=BR') && urls[0].includes('with_watch_monetization_types=flatrate'));
  assert.deepEqual(await buscaSeries(J.hoje, J.fim, { chave: '', get }), []);
});

test('animesAnilist: só data completa na janela, nome em inglês quando houver', () => {
  const r = animesAnilist({ data: { Page: { media: [
    { id: 1, format: 'TV', title: { romaji: 'Shingeki', english: 'Attack' }, startDate: { year: 2027, month: 1, day: 8 } },
    { id: 2, format: 'MOVIE', title: { romaji: 'Só mês' }, startDate: { year: 2027, month: 2 } },
    { id: 3, format: 'TV', title: { romaji: 'Longe' }, startDate: { year: 2027, month: 9, day: 1 } },
  ] } } }, J);
  assert.deepEqual(r.map((a) => [a.nome, a.iso, a.onde]), [['Attack', '2027-01-08', ['Anime (TV)']]]);
});

test('dataAnilist: rejeita data inválida ou com tipo errado', () => {
  assert.equal(dataAnilist({ year: 2027, month: 2, day: 31 }), null);
  assert.equal(dataAnilist({ year: '2027', month: 1, day: 8 }), null);
  assert.equal(dataAnilist({ year: 2027, month: 13, day: 1 }), null);
  assert.equal(dataAnilist(null), null);
  assert.equal(dataAnilist({ year: 2027, month: 1, day: 8 }), '2027-01-08');
});
