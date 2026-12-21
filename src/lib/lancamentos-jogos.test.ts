import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buscaJogosLojas, linkLoja, dataSteam, idsSteam, idsXbox, jogoSteam, jogosNintendo, jogosXbox, juntaLojas } from './lancamentos-jogos.ts';

const HOJE = '2026-12-21';
const FIM = '2027-03-21';

test('dataSteam: só data completa em inglês', () => {
  assert.equal(dataSteam('Feb 4, 2027'), '2027-02-04');
  assert.equal(dataSteam('4 Feb, 2027'), '2027-02-04');
  assert.equal(dataSteam('Q1 2027'), null);
  assert.equal(dataSteam('Coming soon'), null);
  assert.equal(dataSteam('2027'), null);
});

test('Steam: ids do coming_soon e jogo pelo appdetails', () => {
  assert.deepEqual(idsSteam({ coming_soon: { items: [{ id: 10, name: 'A' }, { name: 'sem id' }] } }), [{ id: 10, nome: 'A' }]);
  assert.equal(jogoSteam(10, 'A', { 10: { success: true, data: { type: 'game', name: 'A', release_date: { date: 'Jan 15, 2027' } } } })?.iso, '2027-01-15');
  assert.equal(jogoSteam(10, 'A', { 10: { success: true, data: { type: 'dlc', release_date: { date: 'Jan 15, 2027' } } } }), null);
  assert.equal(jogoSteam(10, 'A', { 10: { success: false } }), null);
});

test('Xbox: ids da lista e data do catálogo', () => {
  assert.deepEqual(idsXbox({ Items: [{ Id: '9NABCDEFGHIJ' }, { Id: 'x' }] }), ['9NABCDEFGHIJ']);
  const r = jogosXbox({ Products: [{ ProductId: '9NABCDEFGHIJ', LocalizedProperties: [{ ProductTitle: 'Jogo X' }], MarketProperties: [{ OriginalReleaseDate: '2027-02-10T00:00:00.0000000Z' }] }] });
  assert.deepEqual(r.map((j) => [j.nome, j.iso, j.plataforma]), [['Jogo X', '2027-02-10', 'Xbox']]);
});

test('Nintendo: data e sistema do Solr', () => {
  const r = jogosNintendo({ response: { docs: [{ title: 'Jogo N', dates_released_dts: ['2027-03-01T00:00:00Z'], url: '/pt-pt/x.html', system_names_txt: ['Nintendo Switch 2'] }, { title: 'sem data' }] } });
  assert.deepEqual(r.map((j) => [j.nome, j.iso, j.plataforma]), [['Jogo N', '2027-03-01', 'Switch 2']]);
});

test('juntaLojas: mesmo jogo em várias lojas vira um item, primeiro na lista; corta 31/12 e fora da janela', () => {
  const j = (nome: string, iso: string, loja: string, plataforma: string) => ({ nome, iso, loja, plataforma, url: `https://${loja}` });
  const r = juntaLojas([
    [j('Solo Xbox', '2027-01-10', 'Xbox', 'Xbox'), j('Grande™', '2027-02-05', 'Xbox', 'Xbox')],
    [j('Grande', '2027-02-04', 'Steam', 'PC'), j('Provisório', '2027-12-31', 'Steam', 'PC'), j('Longe', '2027-06-01', 'Steam', 'PC')],
  ], { hoje: HOJE, fim: FIM });
  assert.deepEqual(r.map((i) => i.nome), ['Grande™', 'Solo Xbox']);
  assert.deepEqual(r[0].onde, ['Xbox', 'PC']);
  assert.equal(r[0].iso, '2027-02-04');
});

test('buscaJogosLojas: uma loja fora do ar não derruba as outras', async () => {
  const get = async (url: string) => {
    if (url.includes('steampowered')) throw new Error('fora');
    if (url.includes('reco-public')) return { Items: [{ Id: '9NABCDEFGHIJ' }] };
    if (url.includes('displaycatalog')) return { Products: [{ ProductId: '9NABCDEFGHIJ', LocalizedProperties: [{ ProductTitle: 'Jogo X' }], MarketProperties: [{ OriginalReleaseDate: '2027-02-10T00:00:00Z' }] }] };
    return { response: { docs: [] } };
  };
  const err = console.error; console.error = () => {};
  const r = await buscaJogosLojas(HOJE, FIM, 90, get);
  console.error = err;
  assert.deepEqual(r.map((i) => i.nome), ['Jogo X']);
});

test('linkLoja: só https nas lojas; resto vira a reserva', () => {
  assert.equal(linkLoja('https://store.steampowered.com/app/1/', 'r'), 'https://store.steampowered.com/app/1/');
  assert.equal(linkLoja('https://evil.com/x', 'r'), 'r');
  assert.equal(linkLoja('javascript:alert(1)', 'r'), 'r');
  assert.equal(jogosNintendo({ response: { docs: [{ title: 'N', dates_released_dts: ['2027-03-01T00:00:00Z'], url: '//evil.com/x' }] } })[0].url, 'https://www.nintendo.com/evil.com/x');
});
