import test from 'node:test';
import assert from 'node:assert/strict';
import { visualMode, kindFor, agentCover, shadowLine, buildDeps, coverRequest } from './pipeline.mjs';
import { candidate, verdict } from './contracts.mjs';

const okV = async (c, r, { bytes }) => verdict({ identity: { pass: true, method: 'rule', score: 1 }, rights: { pass: true, method: 'rule' } }, { phash: bytes.toString('hex').padEnd(16, '0').slice(0, 16), width: 1920, height: 1080 });
const cand = (q, n) => candidate({ url: `https://cdn.x/${n}.jpg`, source: 'steam', credit: `${q} (divulgação / Steam)`, sourcePage: 'https://store.steampowered.com/app/1', query: q });
const deps = (byQuery) => ({
  validate: okV,
  fetchImage: async (u) => Buffer.from(u.match(/(\d+)\.jpg/)[1].padStart(8, '0')),
  adapters: [{ name: 'a', search: async (q) => byQuery[q] || [] }],
});
const out = { title: 'Mario vs Sonic', image_query: 'Mario' };

test('flag: só shadow e on ligam', () => {
  assert.equal(visualMode(undefined), 'off');
  assert.equal(visualMode('sim'), 'off');
  assert.equal(visualMode('shadow'), 'shadow');
  assert.equal(kindFor('filmes'), 'film');
  assert.equal(coverRequest('Mario', out, 'games').entity.kind, 'game');
});

test('capa única no formato antigo de posts', async () => {
  const r = await agentCover(['Mario'], out, 'games', deps({ Mario: [cand('Mario', 1)] }));
  assert.equal(r.cover.cover_url, 'https://cdn.x/1.jpg');
  assert.equal(r.cover.cover_credit, 'Mario (divulgação / Steam)');
  assert.equal(r.cover.cover_source_url, 'https://store.steampowered.com/app/1');
});

test('2 assuntos: monta e junta créditos; faltou a 1ª, nem tenta a 2ª', async () => {
  const d = deps({ Mario: [cand('Mario', 1)], Sonic: [cand('Sonic', 2)] });
  const r = await agentCover(['Mario', 'Sonic'], out, 'games', d, {
    compose: async (urls) => `https://img.popcrash.com.br/m/${urls.length}.jpg`,
    credit: (cs) => ({ cover_credit: cs.map((c) => c.cover_credit).join(' + '), cover_license: 'x', cover_source_url: null }),
  });
  assert.equal(r.cover.cover_url, 'https://img.popcrash.com.br/m/2.jpg');
  assert.match(r.cover.cover_credit, /Mario.*\+.*Sonic/);
  const none = await agentCover(['Nada', 'Sonic'], out, 'games', d);
  assert.equal(none.cover, null);
  assert.equal(none.results.length, 1);
});

test('montagem falhou: fica a capa única', async () => {
  const r = await agentCover(['Mario', 'Sonic'], out, 'games', deps({ Mario: [cand('Mario', 1)], Sonic: [cand('Sonic', 2)] }), {
    compose: async () => { throw new Error('R2 fora'); }, credit: () => ({}),
  });
  assert.equal(r.cover.cover_url, 'https://cdn.x/1.jpg');
});

test('linha de sombra compara caminho atual e agente', () => {
  const line = shadowLine('T', { cover_url: 'https://a/1.jpg' }, { cover: { cover_url: 'https://a/1.jpg' }, results: [], cost: { usd: 0 } });
  assert.equal(JSON.parse(line.replace('[visual] sombra ', '')).igual, true);
});

test('sem tabelas da biblioteca, roda sem banco', async () => {
  const fakeDb = { unsafe: async () => [{ ok: false }] };
  const d = await buildDeps({ db: fakeDb, log: () => {} });
  assert.equal(d.db, null);
  assert.equal(d.planner, undefined);
});
