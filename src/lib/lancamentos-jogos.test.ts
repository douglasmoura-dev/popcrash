import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appIdDoLogo, buscaJogosLojas, linkLoja, dataSteam, idsSteam, jogoSteam, jogosNintendo, juntaLojas } from './lancamentos-jogos.ts';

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
  assert.deepEqual(idsSteam({ items: [{ name: 'A', logo: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/10/capsule_sm_120.jpg?t=1' }, { name: 'sem logo' }] }), [{ id: 10, nome: 'A' }]);
  assert.equal(jogoSteam(10, 'A', { 10: { success: true, data: { type: 'game', name: 'A', release_date: { date: 'Jan 15, 2027' } } } })?.iso, '2027-01-15');
  assert.equal(jogoSteam(10, 'A', { 10: { success: true, data: { type: 'dlc', release_date: { date: 'Jan 15, 2027' } } } }), null);
  assert.equal(jogoSteam(10, 'A', { 10: { success: false } }), null);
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

test('buscaJogosLojas: uma loja fora do ar não derruba a outra', async () => {
  const get = async (url: string) => {
    if (url.includes('steampowered')) throw new Error('fora');
    return { response: { docs: [{ title: 'Jogo N', dates_released_dts: ['2027-02-10T00:00:00Z'], url: '/x' }] } };
  };
  const err = console.error; console.error = () => {};
  const r = await buscaJogosLojas(HOJE, FIM, 90, get);
  console.error = err;
  assert.deepEqual(r.map((i) => i.nome), ['Jogo N']);
});

test('linkLoja: só https nas lojas; resto vira a reserva', () => {
  assert.equal(linkLoja('https://store.steampowered.com/app/1/', 'r'), 'https://store.steampowered.com/app/1/');
  assert.equal(linkLoja('https://evil.com/x', 'r'), 'r');
  assert.equal(linkLoja('javascript:alert(1)', 'r'), 'r');
  assert.equal(jogosNintendo({ response: { docs: [{ title: 'N', dates_released_dts: ['2027-03-01T00:00:00Z'], url: '//evil.com/x' }] } })[0].url, 'https://www.nintendo.com/evil.com/x');
});

test('appIdDoLogo: só https em CDN da Steam, id numérico', () => {
  assert.equal(appIdDoLogo('https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/2050650/capsule.jpg'), 2050650);
  assert.equal(appIdDoLogo('https://evil.com/steam/apps/10/x.jpg'), null);
  assert.equal(appIdDoLogo('http://cdn.steamstatic.com/steam/apps/10/x.jpg'), null);
  assert.equal(appIdDoLogo('https://cdn.steamstatic.com/steam/apps/abc/x.jpg'), null);
  assert.equal(appIdDoLogo(42), null);
});

test('linkLoja: recusa usuário/senha e porta', () => {
  assert.equal(linkLoja('https://user:pw@store.steampowered.com/app/1/', 'r'), 'r');
  assert.equal(linkLoja('https://store.steampowered.com:8443/app/1/', 'r'), 'r');
});

test('juntaLojas: intercala as lojas (a 2ª loja não fica atrás da 1ª inteira)', () => {
  const j = (nome: string, loja: string) => ({ nome, iso: '2027-01-20', loja, plataforma: loja, url: 'https://store.steampowered.com/' });
  const r = juntaLojas([[j('S1', 'Steam'), j('S2', 'Steam'), j('S3', 'Steam')], [j('N1', 'Nintendo'), j('N2', 'Nintendo')]], { hoje: HOJE, fim: FIM });
  assert.deepEqual(r.map((i) => i.nome), ['S1', 'N1', 'S2', 'N2', 'S3']);
});
