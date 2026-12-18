// Banco de imagens próprio (Douglas 15/12). Funções puras sempre; as de banco com VISUAL_TEST_DB (Postgres descartável).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { coverCandidate, creditFromContent, sourcePageFor, postImages, ingestImage, ingestPost, coverTaken, searchBank } from './bank.mjs';
import { findAssets } from './library.mjs';
import { visualRequest } from './contracts.mjs';
import { recordCoverUse, coverAssetsTaken } from './pipeline.mjs';
import { buildSurface, withSurface } from '../a2ui.mjs';

const steam = { cover_url: 'https://shared.steamstatic.com/a/header.jpg', cover_credit: 'Team Cherry (divulgação)', cover_license: 'divulgação', cover_source_url: 'https://store.steampowered.com/app/1' };

test('capa entra no banco só com fonte e direito conhecidos', () => {
  assert.equal(coverCandidate(steam).source, 'steam');
  assert.equal(coverCandidate({ ...steam, cover_url: 'https://img.popcrash.com.br/montagens/x.jpg' }), null);
  assert.equal(coverCandidate({ ...steam, cover_url: 'https://site-qualquer.com/x.jpg' }), null);
  assert.equal(coverCandidate({ ...steam, cover_credit: '', content: '<p>sem crédito</p>' }), null); // sem crédito: canPublish recusa
});

test('banco sem colunas de crédito: crédito do fim do texto e página deduzida do endereço', () => {
  const content = '<!--a2ui:x--><p>texto</p><p><em>Imagem: Fulano / Wikimedia Commons, CC BY-SA 4.0</em></p>';
  assert.deepEqual(creditFromContent(content), { credit: 'Fulano / Wikimedia Commons', license: 'CC BY-SA 4.0' });
  assert.deepEqual(creditFromContent('<p>x</p><p><em>Imagem: Team Cherry (divulgação)</em></p>'), { credit: 'Team Cherry (divulgação)', license: '' });
  assert.equal(sourcePageFor('https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1030300/header.jpg', 'steam'), 'https://store.steampowered.com/app/1030300');
  assert.equal(sourcePageFor('https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Foo_Bar.jpg/1280px-Foo_Bar.jpg', 'commons'), 'https://commons.wikimedia.org/wiki/File:Foo_Bar.jpg');
  const c = coverCandidate({ cover_url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Foo_Bar.jpg', content });
  assert.equal(c.rights, 'licensed');
  assert.equal(c.sourcePage, 'https://commons.wikimedia.org/wiki/File:Foo_Bar.jpg');
});

test('postImages: capa como cover, com o nome do assunto como entidade', () => {
  const [c] = postImages({ ...steam, id: 1, niche: 'games', content: '<p>x</p>' }, { names: ['Hollow Knight: Silksong'] });
  assert.equal(c.role, 'cover');
  assert.deepEqual(c.entities, [{ kind: 'game', name: 'Hollow Knight: Silksong' }]);
});

test('coverTaken não baixa endereço interno (SSRF)', async () => {
  let fetched = 0;
  const db = { unsafe: async () => [] };
  const fetch = async () => { fetched++; return Buffer.alloc(0); };
  for (const u of ['http://169.254.169.254/latest/meta-data', 'https://127.0.0.1/x.jpg', 'https://localhost/x.jpg', 'file:///etc/passwd']) {
    assert.equal(await coverTaken(db, { cover_url: u }, { fetch }), null);
  }
  assert.equal(fetched, 0);
  // Com o download padrão, host que resolve para rede interna é recusado pelo fetchImage.
  const { fetchImage } = await import('./fetch-image.mjs');
  await assert.rejects(fetchImage('http://10.0.0.1/x.jpg'), /não permitida/);
});

const DB = process.env.VISUAL_TEST_DB;
test('banco: guarda sem duplicata e capa não se repete', { skip: !DB && 'sem VISUAL_TEST_DB' }, async () => {
  const postgres = (await import('postgres')).default;
  const db = postgres(DB, { max: 1, onnotice: () => {} });
  try {
    await db.unsafe('drop table if exists visual_searches, visual_asset_uses, visual_asset_entities, visual_assets, posts cascade');
    await db.unsafe(readFileSync(new URL('../../db/visual.sql', import.meta.url), 'utf8'));
    await db.unsafe('create table posts (id int primary key, cover_url text)');
    const img = await sharp({ create: { width: 1600, height: 900, channels: 3, background: '#2a6' } })
      .composite([{ input: Buffer.from('<svg width="1600" height="900"><circle cx="400" cy="300" r="200" fill="#fff"/></svg>') }]).jpeg().toBuffer();
    const other = await sharp(img).flop().jpeg().toBuffer();
    const fetch = async (u) => (u.includes('outra') ? other : img);
    const stored = [];
    const store = async (key) => { stored.push(key); return `https://img.popcrash.com.br/${key}`; };
    const names = ['Hollow Knight: Silksong'];

    const a = await ingestPost(db, { ...steam, id: 1, niche: 'games', content: '' }, { names, fetch, store });
    assert.deepEqual([a.novas, a.repetidas.length], [1, 0]);
    assert.ok(stored.some((k) => k.startsWith('biblioteca/')));
    await db.unsafe("insert into posts values (1, $1)", [steam.cover_url]);

    // Mesma imagem por outro endereço como capa de outra matéria: repetida, não registra uso.
    const mirror = { ...steam, cover_url: 'https://cdn.akamai.steamstatic.com/b/header.jpg' };
    const b = await ingestPost(db, { ...mirror, id: 2, niche: 'games', content: '' }, { names, fetch, store });
    assert.deepEqual(b.repetidas, [1]);
    assert.equal(await coverTaken(db, mirror, { postId: 2, fetch }), 1);
    assert.equal(await coverTaken(db, steam, { postId: 1, fetch }), null); // a própria matéria não conta
    assert.equal(await coverTaken(db, { cover_url: 'https://cdn.akamai.steamstatic.com/outra.jpg' }, { postId: 2, fetch }), null);

    // Reprocessar a mesma matéria não duplica nada.
    const again = await ingestPost(db, { ...steam, id: 1, niche: 'games', content: '' }, { names, fetch, store });
    assert.deepEqual([again.novas, again.reaproveitadas], [0, 1]);
    const [{ n }] = await db.unsafe('select count(*)::int as n from visual_assets');
    const [{ u }] = await db.unsafe('select count(*)::int as u from visual_asset_uses');
    assert.deepEqual([n, u], [1, 1]);

    // Busca: agente (capa) e /admin não oferecem imagem que já é capa; bloco no corpo pode.
    const capa = visualRequest({ entity: { name: names[0], kind: 'game' }, purpose: 'cover' });
    assert.equal((await findAssets(db, capa)).length, 0);
    assert.equal((await findAssets(db, visualRequest({ entity: { name: names[0], kind: 'game' }, purpose: 'inline' }))).length, 1);
    assert.equal((await searchBank(db, 'silksong')).length, 1);
    assert.equal((await searchBank(db, 'silksong', { freeOnly: true })).length, 0);

    // Capa do agente: recurso já registrado como capa não é registrado de novo para outra matéria.
    const [{ id: assetId }] = await db.unsafe('select id from visual_assets limit 1');
    assert.equal(await coverAssetsTaken(db, { assetIds: [Number(assetId)] }, 5), 1);
    const conflicts = await recordCoverUse(db, { assetIds: [Number(assetId)] }, 5, () => {});
    assert.deepEqual(conflicts, [{ assetId: Number(assetId), postId: 1 }]);
    const [{ c }] = await db.unsafe("select count(*)::int as c from visual_asset_uses where post_id = 5");
    assert.equal(c, 0);
  } finally {
    await db.unsafe('drop table if exists visual_searches, visual_asset_uses, visual_asset_entities, visual_assets, posts cascade').catch(() => {});
    await db.end();
  }
});

test('postImages: foto da fonte (R2) entra no banco e as tags viram nomes para a busca', () => {
  const f = { url: `https://img.popcrash.com.br/fonte/${'b'.repeat(24)}.webp`, alt: 'Cena', credito: 'Rockstar via Polygon', licenca: 'Divulgação' };
  const content = withSurface('<p>x</p>', buildSurface([{ component: 'Galeria', titulo: 'Imagens', imagens: [f, { ...f, url: f.url.replace('bbbb', 'cccc') }] }], 'texto'));
  const out = postImages({ id: 2, niche: 'games', title: 'GTA 6 ganha trailer', tags: ['GTA 6', 'Rockstar Games'], source_url: 'https://www.polygon.com/gta-6', content });
  assert.equal(out.length, 2);
  assert.equal(out[0].role, 'inline');
  assert.deepEqual(out[0].entities.map((e) => e.name), ['GTA 6', 'Rockstar Games']);
});
