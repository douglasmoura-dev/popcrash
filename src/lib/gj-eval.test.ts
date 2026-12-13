import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { detectNeeds } from '../../scripts/evals/a2ui-score.mjs';
import { scoreArticle, aggregateArticles, checkTargets, articleRegressions, formats, layoutSignature, inventedNumbers } from '../../scripts/evals/article-score.mjs';
import { gjConfig, bucket, formatFor, canaryDecision } from '../../scripts/gj-rollout.mjs';

const fixtures = JSON.parse(readFileSync(new URL('../../scripts/evals/articles.json', import.meta.url), 'utf8'));
const baseline = JSON.parse(readFileSync(new URL('../../scripts/evals/article-baseline.json', import.meta.url), 'utf8'));
const good = fixtures.filter((i: any) => !i.ruim);

test('fixtures rotuladas, com todos os nichos (inclusive tech/IA) e anotação igual à detecção', () => {
  for (const i of fixtures) assert.ok(i.fixture && /fict[íi]cia/.test(i.rotulo), i.id);
  assert.deepEqual([...new Set(good.map((i: any) => i.niche))].sort(), ['animes', 'cultura_pop', 'filmes', 'games', 'tech_ai']);
  assert.ok(good.filter((i: any) => i.niche === 'tech_ai').length >= 4);
  for (const i of fixtures) assert.deepEqual([...detectNeeds(i)].sort(), [...i.needs].sort(), i.id);
});

test('formato atual bate as metas do #97 e não regride contra a linha de base', () => {
  const { total, por_nicho } = aggregateArticles(good.map(scoreArticle));
  assert.deepEqual(Object.values(checkTargets(total)), [true, true, true, true]);
  assert.equal(Object.keys(por_nicho).length, 5);
  assert.deepEqual(articleRegressions(total, baseline), []);
});

test('cada caso ruim é reprovado na dimensão esperada', () => {
  for (const i of fixtures.filter((x: any) => x.ruim)) {
    const s = scoreArticle(i);
    assert.equal(s.ok, false, i.id);
    assert.equal(s.dims[i.falha], false, `${i.id}: ${i.falha}`);
  }
});

test('legado perde em adequação visual e empata no resto', () => {
  const legacy = aggregateArticles(good.map((i: any) => scoreArticle(formats(i).legado))).total;
  assert.equal(legacy.adequacao_visual_elegiveis.pct, 0);
  for (const d of ['narrativa', 'factualidade', 'acessibilidade', 'seo', 'performance']) assert.equal(legacy[d].pct, 100, d);
  assert.ok(formats({ ...good[0], generativo: { blocks: [] } }).generativo);
});

test('número inventado e assinatura de layout', () => {
  assert.deepEqual(inventedNumbers('<p>Vendeu 12 milhões</p>', 'vendeu 10 milhões'), ['12']);
  assert.deepEqual(inventedNumbers('<p>Vendeu 1.200 cópias</p>', 'vendeu 1200 cópias'), []);
  assert.equal(layoutSignature([], 4), 'texto');
  assert.equal(layoutSignature([{ component: 'Numeros', apos: 2 }], 5), 'meio:Numeros');
});

test('flags: padrão desligado, kill switch e modo inválido viram legado', () => {
  assert.equal(gjConfig({}).mode, 'off');
  assert.equal(gjConfig({ GJ_MODE: 'on', GJ_KILL: '1' }).mode, 'off');
  assert.equal(gjConfig({ GJ_MODE: 'xyz' }).mode, 'off');
  assert.equal(gjConfig({ GJ_CANARY_PCT: '250' }).canaryPct, 100);
  assert.equal(formatFor({ key: 'a', niche: 'games' }, gjConfig({})), 'legado');
  assert.equal(formatFor({ key: 'a', niche: 'games' }, gjConfig({ GJ_MODE: 'shadow' })), 'sombra');
  assert.equal(formatFor({ key: 'a', niche: 'games' }, gjConfig({ GJ_MODE: 'on', GJ_NICHES: 'tech_ai' })), 'legado');
  assert.equal(formatFor({ key: 'a', niche: 'tech_ai' }, gjConfig({ GJ_MODE: 'on', GJ_NICHES: 'tech_ai' })), 'generativo');
});

test('canário: balde estável e proporção perto do percentual', () => {
  assert.equal(bucket('https://x/1'), bucket('https://x/1'));
  const cfg = gjConfig({ GJ_MODE: 'canary', GJ_CANARY_PCT: '10' });
  const n = Array.from({ length: 2000 }, (_, i) => formatFor({ key: `https://fonte/${i}`, niche: 'games' }, cfg)).filter((f) => f === 'generativo').length;
  assert.ok(n > 140 && n < 260, String(n));
  assert.equal(formatFor({ key: 'x', niche: 'games' }, gjConfig({ GJ_MODE: 'canary', GJ_CANARY_PCT: '0' })), 'legado');
});

test('decisão do canário: reverte em meta dura ou regressão, mantém sem amostra, promove quando bate tudo', () => {
  const ok = aggregateArticles(good.map(scoreArticle)).total;
  const legacy = aggregateArticles(good.map((i: any) => scoreArticle(formats(i).legado))).total;
  assert.equal(canaryDecision(ok, legacy, { minSample: 5 }).decisao, 'promover');
  assert.equal(canaryDecision(ok, legacy, { minSample: 50 }).decisao, 'manter');
  assert.equal(canaryDecision({ ...ok, fatos_inventados: 1 }, legacy, { minSample: 5 }).decisao, 'reverter');
  assert.equal(canaryDecision({ ...ok, seo: { ok: 6, de: 12, pct: 50 } }, legacy, { minSample: 5 }).decisao, 'reverter');
});
