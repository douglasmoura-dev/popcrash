// Testes da biblioteca. Funções puras rodam sempre; as de banco rodam com VISUAL_TEST_DB (Postgres descartável).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { hamming, nameKey, variants, mayStore, findAssets, upsertAsset, recordUse, revoke, getSearch, putSearch, cacheStats } from './library.mjs';
import { visualRequest, candidate, verdict } from './contracts.mjs';

test('hamming e nameKey', () => {
  assert.equal(hamming('ffffffffffffffff', 'fffffffffffffffe'), 1);
  assert.equal(hamming('0000000000000000', 'ffffffffffffffff'), 64);
  assert.equal(hamming('abc', 'abcd'), 64);
  assert.equal(nameKey('Pokémon Legends: Z-A'), 'pokemon legends z a');
});

test('variantes nunca ampliam', async () => {
  const img = await sharp({ create: { width: 900, height: 500, channels: 3, background: '#c00' } }).jpeg().toBuffer();
  const v = await variants(img);
  assert.deepEqual(Object.keys(v), ['480', '828']);
  assert.equal((await sharp(v['828']).metadata()).width, 828);
});

test('não guarda cópia de imagem sem direito', () => {
  assert.equal(mayStore('unknown'), false);
  assert.equal(mayStore('revoked'), false);
  assert.equal(mayStore('licensed'), true);
});

const DB = process.env.VISUAL_TEST_DB;
test('biblioteca no banco: grava, acha, deduplica, usa, revoga e cacheia', { skip: !DB && 'sem VISUAL_TEST_DB' }, async () => {
  const postgres = (await import('postgres')).default;
  const db = postgres(DB, { max: 1, onnotice: () => {} });
  try {
    await db.unsafe('drop table if exists visual_searches, visual_asset_uses, visual_asset_entities, visual_assets cascade');
    await db.unsafe(readFileSync(new URL('../../db/visual.sql', import.meta.url), 'utf8'));
    const req = visualRequest({ entity: { name: 'Hollow Knight: Silksong', kind: 'game' }, purpose: 'cover' });
    const cand = { ...candidate({ url: 'https://cdn.steam/x.jpg', source: 'steam', credit: 'Team Cherry (divulgação)', sourcePage: 'https://store.steampowered.com/app/1030300' }), framing: 'wide' };
    const v = verdict({ rights: { pass: true, method: 'rule' }, identity: { pass: true, method: 'rule', score: 0.9 } }, { phash: 'f0f0f0f0f0f0f0f0', width: 1920, height: 1080 });
    const entities = [{ kind: 'game', name: 'Hollow Knight: Silksong' }];
    const stored = [];
    const store = async (key) => { stored.push(key); return `https://img.popcrash.com.br/${key}`; };
    const bytes = await sharp({ create: { width: 1920, height: 1080, channels: 3, background: '#123' } }).jpeg().toBuffer();

    const { asset, created } = await upsertAsset(db, cand, v, { bytes, sha256: 'a'.repeat(64), entities, store });
    assert.equal(created, true);
    assert.match(asset.url, /^https:\/\/img\.popcrash\.com\.br\/biblioteca\//);
    assert.ok(stored.some((k) => k.endsWith('-1600.webp')));

    // mesma imagem visual com outros bytes (1 bit de diferença no dHash) = duplicata
    const again = await upsertAsset(db, cand, { ...v, phash: 'f0f0f0f0f0f0f0f1' }, { sha256: 'b'.repeat(64), entities: [{ kind: 'game', name: 'Silksong' }] });
    assert.equal(again.created, false);
    assert.equal(again.asset.id, asset.id);

    const found = await findAssets(db, visualRequest({ entity: { name: 'silksong', kind: 'game' }, purpose: 'cover' }));
    assert.equal(found.length, 1, 'alias gravado pela duplicata também acha');
    const excl = await findAssets(db, visualRequest({ ...req, constraints: { excludeHashes: ['f0f0f0f0f0f0f0f0'] } }));
    assert.equal(excl.length, 0, 'hash excluído (já usado na matéria) não volta');
    const portrait = await findAssets(db, visualRequest({ ...req, purpose: 'avatar', framing: 'portrait' }));
    assert.equal(portrait.length, 0, 'enquadramento retrato não recebe imagem larga');

    await assert.rejects(upsertAsset(db, { ...cand, rights: 'unknown' }, v, { sha256: 'c'.repeat(64), entities }), /sem veredito ou direito/);

    await recordUse(db, asset.id, 42, 'cover');
    await putSearch(db, req, { assetIds: [asset.id] });
    assert.deepEqual((await getSearch(db, req)).assetIds, [asset.id]);

    assert.deepEqual(await revoke(db, asset.id, 'direitos retirados'), [42]);
    assert.equal((await findAssets(db, req)).length, 0);
    assert.equal(await getSearch(db, req), null, 'revogar limpa o cache que apontava para o recurso');
    assert.equal((await cacheStats(db)).uses, 1);
  } finally {
    await db.end();
  }
});
