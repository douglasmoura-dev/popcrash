import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, surfaceBlocks, validBlocks } from '../../scripts/a2ui.mjs';
import { personPhoto, stripPhotos, withCastPhotos, commonsPhoto } from '../../scripts/cast-photos.mjs';

const src = 'Duna: Parte Três traz Timothée Chalamet como Paul e Zendaya como Chani. Leto II é filho de Paul e Chani. Estreia na HBO Max e no Prime Video.';
const elenco = { component: 'Elenco', pessoas: [{ nome: 'Timothée Chalamet', papel: 'Paul' }, { nome: 'Zendaya', papel: 'Chani' }] };
const fake = (results: any[]) => async () => ({ results });

test('#75 foto só com nome idêntico e único no TMDB', async () => {
  assert.deepEqual(await personPhoto('Zendaya', fake([{ id: 505710, name: 'Zendaya', profile_path: '/abc123.jpg' }])),
    { url: 'https://image.tmdb.org/t/p/w185/abc123.jpg', credito: 'TMDB', pagina: 'https://www.themoviedb.org/person/505710' });
  assert.equal(await personPhoto('Zendaya', fake([{ id: 1, name: 'Zendaya Coleman', profile_path: '/a.jpg' }])), null);
  assert.equal(await personPhoto('Zendaya', fake([{ id: 1, name: 'Zendaya', profile_path: '/a.jpg' }, { id: 2, name: 'Zendaya', profile_path: '/b.jpg' }])), null);
  assert.equal(await personPhoto('Zendaya', fake([{ id: 1, name: 'Zendaya', profile_path: '/../x.svg' }])), null);
});

test('#75 IA não põe foto; código põe e a evidência continua', async () => {
  const ai = [{ ...elenco, pessoas: [{ nome: 'Zendaya', papel: 'Chani', foto: { url: 'https://image.tmdb.org/t/p/w185/x.jpg', credito: 'TMDB', pagina: 'https://www.themoviedb.org/person/1' } }, elenco.pessoas[0]] }];
  const [clean] = validBlocks(stripPhotos(ai), src);
  assert.ok(clean.pessoas.every((p: any) => !p.foto));
  const s = buildSurface([clean], src);
  const semWiki = { wd: async () => ({ search: [] }), cm: async () => ({}) };
  const out = await withCastPhotos(s, async (q: string) => ({ results: q === 'Zendaya' ? [{ id: 7, name: 'Zendaya', profile_path: '/z.jpg' }] : [] }), semWiki);
  const [b] = surfaceBlocks(out);
  assert.equal(b.pessoas.find((p: any) => p.nome === 'Zendaya').foto.url, 'https://image.tmdb.org/t/p/w185/z.jpg');
  assert.ok(!b.pessoas.find((p: any) => p.nome === 'Timothée Chalamet').foto);
  assert.ok(b.evidencias?.length);
});

test('#75 foto de outro host ou sem página do TMDB é descartada', () => {
  const [b] = validBlocks([{ ...elenco, pessoas: [{ nome: 'Zendaya', foto: { url: 'https://evil.example/z.jpg', credito: 'TMDB', pagina: 'https://www.themoviedb.org/person/1' } }, { nome: 'Timothée Chalamet', foto: { url: 'https://image.tmdb.org/t/p/w185/a.jpg', credito: 'TMDB', pagina: 'https://evil.example' } }] }]);
  assert.ok(b.pessoas.every((p: any) => !p.foto));
});

test('#75 Personagens: relação só quando a fonte liga os dois', () => {
  const [b] = validBlocks([{ component: 'Personagens', itens: [
    { nome: 'Leto II', descricao: 'Herdeiro', relacao: { com: 'Paul', tipo: 'filho de' } },
    { nome: 'Paul', relacao: { com: 'Chani', tipo: 'marido de' } },
    { nome: 'Zendaya', relacao: { com: 'Paul', tipo: 'como' } },
    { nome: 'Chani' },
    { nome: 'Alia', descricao: 'Irmã de Paul' },
  ] }], src);
  assert.deepEqual(b.itens.map((i: any) => i.nome), ['Leto II', 'Paul', 'Zendaya', 'Chani']);
  assert.ok(!b.itens[2].relacao, 'Zendaya e Paul não estão na mesma frase com a relação');
  assert.deepEqual(b.itens[0].relacao, { com: 'Paul', tipo: 'filho de' });
  assert.ok(!b.itens[1].relacao);
});

test('#75 FichaTitulo: plataformas citadas', () => {
  const [b] = validBlocks([{ component: 'FichaTitulo', nome: 'Duna: Parte Três', tipo: 'filme', plataformas: ['HBO Max', 'Prime Video', 'Netflix'], estreia: 'dezembro' }], src + ' Chega em dezembro.');
  assert.deepEqual(b.plataformas, ['HBO Max', 'Prime Video']);
});

test('homônimos: vale o dominante em popularidade; empate continua ambíguo', async () => {
  const fake = (results: unknown[]) => async () => ({ results });
  const brad = await personPhoto('Brad Pitt', fake([
    { id: 287, name: 'Brad Pitt', profile_path: '/bp.jpg', popularity: 40 },
    { id: 9, name: 'Brad Pitt', profile_path: '/x.jpg', popularity: 0.6 },
  ]));
  assert.equal(brad?.pagina, 'https://www.themoviedb.org/person/287');
  assert.equal(await personPhoto('Ana Souza', fake([
    { id: 1, name: 'Ana Souza', profile_path: '/a.jpg', popularity: 5 },
    { id: 2, name: 'Ana Souza', profile_path: '/b.jpg', popularity: 4 },
  ])), null);
});

test('erro do TMDB (429): tenta de novo uma vez', async () => {
  let n = 0;
  const flaky = async () => { if (n++ === 0) throw new Error('429'); return { results: [{ id: 3, name: 'Carla Gugino', profile_path: '/c.jpg' }] }; };
  assert.equal((await personPhoto('Carla Gugino', flaky, 1))?.pagina, 'https://www.themoviedb.org/person/3');
});

// Wikidata/Commons falsos: busca devolve os itens dados; cada item tem P31/P106/P18.
const wdFake = (itens: Record<string, any>) => async (p: Record<string, string>) => {
  if (p.action === 'wbsearchentities') return { search: Object.entries(itens).map(([id, e]) => ({ id, label: e.label })) };
  const claim = (v: string[]) => v.map((x) => ({ mainsnak: { datavalue: { value: { id: x } } } }));
  return { entities: Object.fromEntries(p.ids.split('|').map((id) => [id, { claims: {
    P31: claim(itens[id].p31 || ['Q5']), P106: claim(itens[id].p106 || []), ...(itens[id].p18 ? { P18: [{ mainsnak: { datavalue: { value: itens[id].p18 } } }] } : {}) } }])) };
};
const cmFake = (licenca: string, autor = 'Gage Skidmore') => async () => ({ query: { pages: { 1: { imageinfo: [{
  thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Joy.jpg/370px-Joy.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Joy.jpg',
  extmetadata: { LicenseShortName: { value: licenca }, Artist: { value: `<a href="x">${autor}</a>` } } }] } } } });

test('sem TMDB, foto livre do Wikidata/Commons com autor e licença; validador aceita', async () => {
  const f = await commonsPhoto('Joy Woods', { wd: wdFake({ Q1: { label: 'Joy Woods', p106: ['Q33999'], p18: 'Joy.jpg' } }), cm: cmFake('CC BY-SA 4.0') });
  assert.deepEqual(f, { url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Joy.jpg/370px-Joy.jpg', credito: 'Gage Skidmore / Wikimedia Commons', licenca: 'CC BY-SA 4.0', pagina: 'https://commons.wikimedia.org/wiki/File:Joy.jpg' });
  const [b] = validBlocks([{ ...elenco, pessoas: [{ nome: 'Zendaya', foto: f }, elenco.pessoas[0]] }]);
  assert.deepEqual(b.pessoas[0].foto, f);
});

test('Commons: recusa licença não livre, homônimo, quem não é do entretenimento e sem imagem', async () => {
  const um = wdFake({ Q1: { label: 'Joy Woods', p106: ['Q33999'], p18: 'Joy.jpg' } });
  assert.equal(await commonsPhoto('Joy Woods', { wd: um, cm: cmFake('CC BY-NC 2.0') }), null);
  assert.equal(await commonsPhoto('Joy Woods', { wd: um, cm: cmFake('CC BY-ND 4.0') }), null);
  assert.equal(await commonsPhoto('Joy Woods', { wd: wdFake({ Q1: { label: 'Joy Woods', p106: ['Q33999'], p18: 'a.jpg' }, Q2: { label: 'Joy Woods', p106: ['Q10800557'], p18: 'b.jpg' } }), cm: cmFake('CC0') }), null);
  assert.equal(await commonsPhoto('Joy Woods', { wd: wdFake({ Q1: { label: 'Joy Woods', p106: ['Q82955'], p18: 'a.jpg' } }), cm: cmFake('CC0') }), null);
  assert.equal(await commonsPhoto('Joy Woods', { wd: wdFake({ Q1: { label: 'Joy Woods', p106: ['Q33999'] } }), cm: cmFake('CC0') }), null);
  assert.equal(await commonsPhoto('Joy Woods', { wd: wdFake({ Q1: { label: 'Joy Woodson', p106: ['Q33999'], p18: 'a.jpg' } }), cm: cmFake('CC0') }), null);
});

test('foto do Commons sem licença livre ou sem página do arquivo é descartada no validador', () => {
  const base = { url: 'https://upload.wikimedia.org/a.jpg', credito: 'X / Wikimedia Commons', licenca: 'CC BY 4.0', pagina: 'https://commons.wikimedia.org/wiki/File:A.jpg' };
  const [b] = validBlocks([{ ...elenco, pessoas: [{ nome: 'Zendaya', foto: { ...base, licenca: 'All rights reserved' } }, { nome: 'Timothée Chalamet', foto: { ...base, pagina: 'https://evil.example' } }] }]);
  assert.ok(b.pessoas.every((p: any) => !p.foto));
});

test('Commons: grafias de licença livre aceitas, NC/ND não', async () => {
  const um = wdFake({ Q1: { label: 'Joy Woods', p106: ['Q33999'], p18: 'Joy.jpg' } });
  for (const l of ['CC-BY-4.0', 'CC0-1.0', 'CC0', 'Public domain', 'CC BY-SA 3.0']) assert.ok(await commonsPhoto('Joy Woods', { wd: um, cm: cmFake(l) }), l);
  for (const l of ['CC-BY-NC-4.0', 'CC BY-NC-SA 2.0', 'CC BY-ND 4.0', 'Copyrighted']) assert.equal(await commonsPhoto('Joy Woods', { wd: um, cm: cmFake(l) }), null, l);
});

test('/admin: opções de foto listam homônimos do TMDB com o que fizeram e a do Commons', async () => {
  const { opcoesDeFoto, fotosNasPessoas } = await import('../../scripts/cast-photos.mjs');
  const busca = fake([
    { id: 1, name: 'Paulo Betti', profile_path: '/a.jpg', known_for: [{ title: 'Filme X' }, { name: 'Série Y' }] },
    { id: 2, name: 'Paulo Betti', profile_path: null },
    { id: 3, name: 'Paulo Betti Jr', profile_path: '/../x.svg' },
  ]);
  const sem = { wd: async () => ({ search: [] }), cm: async () => ({}) };
  const ops = await opcoesDeFoto('Paulo Betti', busca, sem);
  assert.equal(ops.length, 1);
  assert.equal(ops[0].url, 'https://image.tmdb.org/t/p/w185/a.jpg');
  assert.match(ops[0].legenda, /Filme X, Série Y/);
  const pessoas: any[] = [{ nome: 'Paulo Betti' }, { nome: 'Ninguém' }];
  assert.equal(await fotosNasPessoas(pessoas, async (q: string) => (q === 'Paulo Betti' ? { results: [{ id: 1, name: 'Paulo Betti', profile_path: '/a.jpg' }] } : { results: [] }), sem), 1);
  assert.equal(pessoas[0].foto.pagina, 'https://www.themoviedb.org/person/1');
  assert.equal(pessoas[1].foto, undefined);
});

test('Commons por item do Wikidata (qid): resolve homônimo, recusa quem não é pessoa e id inválido', async () => {
  const dois = wdFake({ Q1: { label: 'Joy Woods', p106: ['Q33999'], p18: 'a.jpg' }, Q2: { label: 'Joy Woods', p106: ['Q10800557'], p18: 'b.jpg' } });
  assert.equal(await commonsPhoto('Joy Woods', { wd: dois, cm: cmFake('CC0') }), null);
  assert.ok(await commonsPhoto('Q2', { wd: dois, cm: cmFake('CC0'), qid: 'Q2' }));
  assert.equal(await commonsPhoto('x', { wd: dois, cm: cmFake('CC0'), qid: 'Q2; drop' }), null);
});
