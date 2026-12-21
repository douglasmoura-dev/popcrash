import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buscaFilmes, buscaJogos, candidatosTmdb, dataExtenso, estreiaBrasil, jogosDaRawg, juntaAgenda, type ItemLancamento } from './lancamentos.ts';

const HOJE = '2026-12-21';

test('dataExtenso: formato da agenda', () => {
  assert.equal(dataExtenso('2027-02-04'), '4 de fevereiro de 2027');
});

test('jogosDaRawg: só data cravada, futura, sem 31/12 e com gente esperando', () => {
  const json = { results: [
    { name: 'Jogo A', slug: 'jogo-a', released: '2027-01-15', tba: false, added: 500, parent_platforms: [{ platform: { name: 'PC' } }, { platform: { name: 'PlayStation' } }] },
    { name: 'TBA', slug: 'tba', released: '2027-02-01', tba: true, added: 900 },
    { name: 'Provisório', slug: 'p', released: '2027-12-31', tba: false, added: 900 },
    { name: 'Passado', slug: 'x', released: '2026-12-01', tba: false, added: 900 },
    { name: 'Ninguém liga', slug: 'n', released: '2027-01-10', tba: false, added: 2 },
  ] };
  const r = jogosDaRawg(json, { hoje: HOJE, fim: '2028-01-31' });
  assert.deepEqual(r.map((g) => g.nome), ['Jogo A']);
  assert.deepEqual(r[0].onde, ['PC', 'PlayStation']);
  assert.equal(r[0].fonte?.url, 'https://rawg.io/games/jogo-a');
  assert.deepEqual(jogosDaRawg({ erro: 1 }, { hoje: HOJE, fim: '2027-03-01' }), []);
});

test('estreiaBrasil: usa a data BR de cinema; sem BR = null', () => {
  const datas = { results: [
    { iso_3166_1: 'US', release_dates: [{ type: 3, release_date: '2027-01-01T00:00:00.000Z' }] },
    { iso_3166_1: 'BR', release_dates: [{ type: 4, release_date: '2027-01-02T00:00:00.000Z' }, { type: 3, release_date: '2027-01-22T00:00:00.000Z' }] },
  ] };
  assert.equal(estreiaBrasil(datas), '2027-01-22');
  assert.equal(estreiaBrasil({ results: [datas.results[0]] }), null);
});

test('candidatosTmdb: mais populares primeiro, sem adulto', () => {
  const r = candidatosTmdb({ results: [{ id: 1, title: 'B', popularity: 5 }, { id: 2, title: 'A', popularity: 50 }, { id: 3, title: 'X', popularity: 99, adult: true }] });
  assert.deepEqual(r.map((c) => c.id), [2, 1]);
});

const ext = (nome: string, iso: string, fonte = 'TMDB'): ItemLancamento => ({ nome, data: iso, iso, niche: null, fonte: { nome: fonte, url: 'https://x' } });

test('juntaAgenda: matéria ganha do externo com o mesmo nome, ordena por data e limita por fonte', () => {
  const materia = [{ nome: 'Exodus', data: '7 de abril de 2027', iso: '2027-04-07', href: '/posts/exodus', materia: 'M', niche: 'games' }];
  const filmes = [ext('Filme 1', '2027-01-05'), ext('Filme 2', '2027-01-06'), ext('Filme 3', '2027-01-07')];
  const jogos = [ext('EXODUS', '2027-04-07', 'RAWG'), ext('Jogo 1', '2027-02-01', 'RAWG')];
  const r = juntaAgenda(materia, [filmes, jogos], { hoje: HOJE, porFonte: 2 });
  assert.deepEqual(r.map((i) => i.nome), ['Filme 1', 'Filme 2', 'Jogo 1', 'Exodus']);
  assert.equal(r.find((i) => i.nome === 'Exodus')?.materia, 'M');
});

test('busca: sem chave não chama a API', async () => {
  let chamou = false;
  const get = async () => { chamou = true; return {}; };
  assert.deepEqual(await buscaJogos(HOJE, { chave: '', get }), []);
  assert.deepEqual(await buscaFilmes(HOJE, { chave: '', get }), []);
  assert.equal(chamou, false);
});

test('buscaFilmes: discover + release_dates, chave v3 na query', async () => {
  const urls: string[] = [];
  const get = async (url: string) => {
    urls.push(url);
    if (url.includes('/discover/movie')) return { results: [{ id: 7, title: 'Filme BR', popularity: 10 }, { id: 8, title: 'Sem BR', popularity: 9 }] };
    if (url.includes('/movie/7/')) return { results: [{ iso_3166_1: 'BR', release_dates: [{ type: 3, release_date: '2027-01-15T00:00:00.000Z' }] }] };
    return { results: [] };
  };
  const r = await buscaFilmes(HOJE, { chave: 'abc', get });
  assert.deepEqual(r.map((f) => [f.nome, f.iso]), [['Filme BR', '2027-01-15']]);
  assert.ok(urls[0].includes('region=BR') && urls[0].includes('api_key=abc'));
});
