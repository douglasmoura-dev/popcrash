import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { research, cleanQueries, baseQueries, llmPlanner } from './research.mjs';
import { visualRequest, candidate, verdict } from './contracts.mjs';
import { commonsCandidate, fromOldCover } from './adapters.mjs';

const req = (extra = {}) => visualRequest({ entity: { name: 'Hollow Knight: Silksong', kind: 'game' }, context: { title: 'Silksong ganha data', niche: 'games' }, purpose: 'cover', ...extra });
const steamCand = (n) => candidate({ url: `https://cdn.steam/${n}.jpg`, source: 'steam', credit: 'Team Cherry (divulgação / Steam)', sourcePage: 'https://store.steampowered.com/app/1030300', query: 'x' });
const okValidate = async (c, r, { bytes }) => verdict({ identity: { pass: true, method: 'rule', score: 1 }, rights: { pass: true, method: 'rule' } },
  { phash: bytes.toString('hex').padEnd(16, '0').slice(0, 16), width: 1920, height: 1080 });
const fetchImage = async (url) => Buffer.from(url.match(/(\d+)\.jpg/)[1].padStart(8, '0'));

test('consultas do planner nunca trazem URL nem markup', () => {
  assert.deepEqual(cleanQueries(['Silksong', 'https://x.com/a.jpg', 'foo.png', '<b>x</b>', 'Hollow Knight Silksong', 'a', 'Team Cherry', 'extra']),
    ['Silksong', 'Hollow Knight Silksong', 'Team Cherry']);
  assert.deepEqual(baseQueries(req({ entity: { name: 'iPhone', kind: 'product', version: '17 Pro', aliases: ['iPhone 17 Pro'] } })), ['iPhone 17 Pro', 'iPhone']);
});

test('planner usa o LLM só para texto e ignora links', async () => {
  const plan = llmPlanner(async () => '1. Hollow Knight Silksong\n- https://evil.com/x.jpg\nSilksong');
  assert.deepEqual(await plan(req()), ['Hollow Knight Silksong', 'Silksong']);
});

test('sem biblioteca: busca nas fontes, valida e para na quantidade pedida', async () => {
  const calls = [];
  const adapters = [{ name: 'a', search: async (q) => { calls.push(q); return [steamCand(1), steamCand(2), steamCand(3)]; } }];
  const r = await research(req({ count: 2 }), { adapters, validate: okValidate, fetchImage });
  assert.equal(r.assets.length, 2);
  assert.equal(r.abstained, false);
  assert.equal(calls.length, 1);
  assert.equal(r.cost.externalCalls, 3); // 1 busca + 2 downloads
});

test('candidato sem direito nem é baixado; reprovado no validador não entra', async () => {
  const bad = candidate({ url: 'https://x.org/1.jpg', source: 'openverse', license: 'BY-NC 2.0', credit: 'a', sourcePage: 'https://x.org' });
  let downloads = 0;
  const r = await research(req(), {
    adapters: [{ name: 'a', search: async () => [bad, steamCand(9)] }],
    validate: async () => verdict({ identity: { pass: false, method: 'vision' } }),
    fetchImage: async (u) => { downloads++; return fetchImage(u); },
  });
  assert.equal(downloads, 1);
  assert.equal(r.abstained, true);
  assert.match(r.reason, /identidade e direito/);
});

test('fonte que falha não derruba a pesquisa e orçamento é respeitado', async () => {
  const r = await research(req({ budget: { maxExternalCalls: 2 } }), {
    adapters: [{ name: 'quebra', search: async () => { throw new Error('500'); } }, { name: 'ok', search: async () => [steamCand(1)] }],
    validate: okValidate, fetchImage,
  });
  assert.equal(r.cost.failures >= 1, true);
  assert.equal(r.cost.externalCalls <= 2, true);
});

test('duplicata visual dentro do mesmo pedido não entra duas vezes', async () => {
  const r = await research(req({ count: 2 }), {
    adapters: [{ name: 'a', search: async () => [steamCand(1), steamCand(2)] }],
    validate: async (c, rq, { known }) => verdict({ duplicate: { pass: !known.includes('dup0000000000000'), method: 'hash' }, rights: { pass: true, method: 'rule' } }, { phash: 'dup0000000000000', width: 1920, height: 1080 }),
    fetchImage,
  });
  assert.equal(r.assets.length, 1);
});

test('adaptador Commons só aceita licença livre e assunto da busca', () => {
  const page = (license, title = 'File:Hollow Knight Silksong logo art.jpg') => ({ title, imageinfo: [{ thumburl: 'https://upload.wikimedia.org/a.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:A.jpg', thumbwidth: 1200, thumbheight: 675, extmetadata: { LicenseShortName: { value: license }, Artist: { value: '<a>Fulano</a>' } } }] });
  assert.equal(commonsCandidate(page('CC BY-SA 4.0', 'File:Hollow Knight Silksong poster.jpg'), 'Hollow Knight Silksong').rights, 'licensed');
  assert.equal(commonsCandidate(page('Fair use', 'File:Hollow Knight Silksong poster.jpg'), 'Hollow Knight Silksong'), null);
  assert.equal(commonsCandidate(page('CC0', 'File:Hollow Knight Silksong logo.svg.png'), 'Hollow Knight Silksong'), null);
  assert.equal(commonsCandidate(page('CC0', 'File:Vitral da igreja.jpg'), 'Windows 11'), null);
});

test('formato antigo de capa vira candidato com fonte e direito', () => {
  const c = fromOldCover({ cover_url: 'https://image.tmdb.org/t/p/original/x.jpg', cover_credit: 'Duna (divulgação / TMDB)', cover_license: 'material de divulgação', cover_source_url: 'https://www.themoviedb.org/movie/1' }, 'Duna');
  assert.equal(c.source, 'tmdb');
  assert.equal(c.rights, 'press_kit');
  assert.equal(fromOldCover({ cover_url: 'https://images.pexels.com/x.jpg', cover_credit: 'Ana / Pexels', cover_license: 'licença Pexels', cover_source_url: 'https://www.pexels.com/photo/1' }, 'x').rights, 'stock');
});

const DB = process.env.VISUAL_TEST_DB;
test('com biblioteca: 2ª matéria da mesma entidade reaproveita imagem do corpo, capa não se repete; abstenção fica em cache', { skip: !DB && 'sem VISUAL_TEST_DB' }, async () => {
  const postgres = (await import('postgres')).default;
  const db = postgres(DB, { max: 1, onnotice: () => {} });
  try {
    await db.unsafe('drop table if exists visual_searches, visual_asset_uses, visual_asset_entities, visual_assets cascade');
    await db.unsafe(readFileSync(new URL('../../db/visual.sql', import.meta.url), 'utf8'));
    const img = await sharp({ create: { width: 1920, height: 1080, channels: 3, background: '#345' } }).jpeg().toBuffer();
    let searches = 0;
    const deps = { db, validate: okValidate, fetchImage: async () => img, adapters: [{ name: 'a', search: async () => { searches++; return [steamCand(1)]; } }] };
    const inline = { purpose: 'inline' };
    const first = await research(req(inline), { ...deps, postId: 1 });
    assert.equal(first.from, 'search');
    const second = await research(req(inline), { ...deps, postId: 2 });
    assert.equal(second.from, 'library');
    assert.equal(second.cost.externalCalls, 0);
    assert.equal(searches, 1);
    const [{ n }] = await db`select count(*)::int as n from visual_asset_uses`;
    assert.equal(n, 2);

    // Capa (Douglas 15/12, "imagens não podem ser repetidas"): a mesma imagem não vira capa de outra matéria,
    // nem pela biblioteca nem achada de novo na busca externa.
    const c1 = await research(req(), { ...deps, postId: 3 });
    assert.equal(c1.assets.length, 1);
    const c2 = await research(req(), { ...deps, postId: 4, ignoreCache: true });
    assert.equal(c2.assets.length, 0);

    const none = { ...deps, adapters: [{ name: 'vazio', search: async () => { searches++; return []; } }] };
    const r1 = await research(visualRequest({ entity: { name: 'Jogo Inexistente', kind: 'game' }, purpose: 'cover' }), none);
    const r2 = await research(visualRequest({ entity: { name: 'Jogo Inexistente', kind: 'game' }, purpose: 'cover' }), none);
    assert.equal(r1.abstained && r2.abstained, true);
    assert.equal(r2.from, 'cache');

    // Fonte fora do ar não grava abstenção: a próxima rodada tenta de novo.
    const down = { ...deps, adapters: [{ name: 'fora', search: async () => { throw new Error('fetch failed'); } }] };
    const q = visualRequest({ entity: { name: 'Jogo Com Fonte Fora', kind: 'game' }, purpose: 'cover' });
    await research(q, down);
    assert.equal((await research(q, down)).from, 'search');
  } finally { await db.end(); }
});

test('defaultDeps traz validador e download seguro reais', async () => {
  const { defaultDeps } = await import('./research.mjs');
  const d = await defaultDeps();
  assert.equal(typeof d.validate, 'function');
  await assert.rejects(d.fetchImage('http://127.0.0.1/x.jpg'), /não permitida/);
});

test('failedChecks: lista as checagens reprovadas com motivo', async () => {
  const { failedChecks } = await import('./research.mjs');
  assert.equal(failedChecks(null), 'sem veredito');
  assert.equal(failedChecks({ checks: { rights: { pass: false, reason: 'sem licença' }, resolution: { pass: true }, identity: { pass: false } } }),
    'rights (sem licença), identity');
});

test('imagem ampliada sem R2 para guardar não entra (URL original continua pequena)', async () => {
  const adapters = [{ name: 'a', search: async () => [steamCand(1)] }];
  const upValidate = async (c, r, ctx) => verdict({ identity: { pass: true, method: 'rule', score: 1 } }, { phash: 'abc0000000000000', width: 1600, height: 900, upscaled: true });
  const r = await research(req(), { adapters, validate: upValidate, fetchImage });
  assert.equal(r.assets.length, 0);
});

test('adaptador Commons guarda descrição e categorias como prova (evidence), sem o título', () => {
  const p = { title: 'File:Liniker 2019.jpg', imageinfo: [{ thumburl: 'https://upload.wikimedia.org/l.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:L.jpg', thumbwidth: 1280, thumbheight: 853,
    extmetadata: { LicenseShortName: { value: 'CC BY 2.0' }, ImageDescription: { value: '<b>Show no Rio</b>' }, Categories: { value: 'Liniker|Concerts in Rio de Janeiro' } } }] };
  const c = commonsCandidate(p, 'Liniker');
  assert.equal(c.evidence, 'Show no Rio Liniker · Concerts in Rio de Janeiro');
});
