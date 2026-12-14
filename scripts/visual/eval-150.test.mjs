// Testes do harness de evals visuais (#150): pontuação, corpus único e avaliação humana às cegas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { creditFromText, sourcePageFromUrl, sourceOf, scoreVisual, identityByMetadata, aggregateVisual, checkVisualTargets, visualRegressions, compareVisual, dhash, hamming } from '../evals/visual-pipeline-score.mjs';
import { selectCorpus } from '../evals/corpus-shared.mjs';
import { buildSheet, summarize, renderHtml } from '../evals/cover-review.mjs';

const base = { id: '1', niche: 'games', status: 'published', title: 'GTA 6 ganha data', html: '<p>Sai em maio.</p>', blocks: [] };

test('sourceOf reconhece fontes da capa', () => {
  assert.equal(sourceOf('https://upload.wikimedia.org/wikipedia/commons/a/a6/X.jpg'), 'commons');
  assert.equal(sourceOf('https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1/header.jpg'), 'steam');
  assert.equal(sourceOf('https://img.popcrash.com.br/fallback/games/3.jpg'), 'r2_fallback');
  assert.equal(sourceOf('https://img.popcrash.com.br/duplas/a.jpg'), 'composed');
  assert.equal(sourceOf('https://img.popcrash.com.br/capas/2816a3b9-character-4d1d.jpg'), 'composed');
  assert.equal(sourceOf('https://img.popcrash.com.br/admin/83-1797217548601.jpg'), 'composed');
  assert.equal(sourceOf('https://img.popcrash.com.br/capas/2816a3b9-ai_concept-4d1d.jpg'), 'ai');
  assert.equal(sourceOf('https://evil.example.com/capas/a.jpg'), null);
  assert.equal(sourceOf('https://evil.example.com/a.jpg'), null);
  assert.equal(sourceOf('não é url'), null);
});

test('capa do Commons com licença livre, crédito e página é publicável', () => {
  const item = { ...base, cover_url: 'https://upload.wikimedia.org/a.jpg', cover_credit: 'Fulano / Wikimedia Commons',
    cover_license: 'CC BY-SA 4.0', cover_source_url: 'https://commons.wikimedia.org/wiki/File:A.jpg' };
  const s = scoreVisual(item, { width: 1600, height: 900 });
  assert.equal(s.checks.direito, true);
  assert.equal(s.abstencao, false);
  assert.equal(s.checks.identidade, null, 'sem juiz = não medido');
  assert.equal(s.adequada, null, 'sem juiz nem download confirmado não declara adequação');
  assert.equal(scoreVisual(item, { opens: true, width: 1600, height: 900, vision: { identidade: true, relevancia: null } }).adequada, true);
});

test('sem página de origem ou com licença desconhecida não tem direito comprovado', () => {
  const steam = scoreVisual({ ...base, cover_url: 'https://shared.akamai.steamstatic.com/a.jpg', cover_credit: 'Divulgação / Steam' }, { width: 1920, height: 1080 });
  assert.equal(steam.sem_direito, true);
  assert.equal(steam.motivo_direito, 'sem_pagina_origem');
  const nc = scoreVisual({ ...base, cover_url: 'https://upload.wikimedia.org/a.jpg', cover_credit: 'X', cover_license: 'CC BY-NC 2.0', cover_source_url: 'https://commons.wikimedia.org/wiki/File:A.jpg' });
  assert.equal(nc.motivo_direito, 'licenca_desconhecida');
});

test('arte genérica do R2 é abstenção, juiz negativo é imagem incorreta, duplicata reprova', () => {
  const fb = scoreVisual({ ...base, cover_url: 'https://img.popcrash.com.br/fallback/games/1.jpg' }, { width: 1200, height: 630 });
  assert.equal(fb.abstencao, true);
  assert.equal(fb.adequada, false);
  const wrong = scoreVisual({ ...base, cover_url: 'https://upload.wikimedia.org/a.jpg', cover_credit: 'X', cover_license: 'CC0', cover_source_url: 'https://commons.wikimedia.org/wiki/File:A.jpg' },
    { width: 1600, height: 900, vision: { identidade: false, relevancia: true }, dupOf: '9' });
  assert.equal(wrong.incorreta, true);
  assert.equal(wrong.checks.sem_duplicata, false);
});

test('agregado: não medido fica fora do denominador e meta sem juiz não conta como atingida', () => {
  const ok = scoreVisual({ ...base, cover_url: 'https://upload.wikimedia.org/a.jpg', cover_credit: 'X', cover_license: 'CC0', cover_source_url: 'https://commons.wikimedia.org/wiki/File:A.jpg' }, { width: 1600, height: 900 });
  const fb = scoreVisual({ ...base, id: '2', niche: 'filmes', cover_url: 'https://img.popcrash.com.br/fallback/f/1.jpg' }, {});
  const r = aggregateVisual([ok, fb], { humano: { 1: { nota: 5, flags: [] }, 2: { nota: 2, flags: ['generica'] } } });
  assert.equal(r.total.adequacao_visual.pct, 0);
  assert.equal(r.total.adequacao_visual.de, 1);
  assert.equal(r.total.adequacao_visual.nao_medido, 1);
  assert.equal(r.total.checks.resolucao.de, 1);
  assert.equal(r.total.checks.resolucao.nao_medido, 1);
  assert.equal(r.total.abstencoes.ok, 1);
  assert.equal(r.total.custo_medio_usd, null, 'pipeline atual não registra custo');
  assert.equal(r.total.estetica_humana.media, 3.5);
  assert.deepEqual(Object.keys(r.por_nicho), ['filmes', 'games']);
  const t = checkVisualTargets(r.total);
  assert.equal(t.adequacao_visual, false);
  assert.equal(t.imagens_incorretas_publicadas, 'nao_medido');
});

test('custo, cache e latência vêm do ledger do agente', () => {
  const s = scoreVisual({ ...base, cover_url: '' }, { abstained: true, cost: { usd: 0.002, cacheHits: 3, cacheMisses: 1, externalCalls: 4, visionCalls: 1 }, ms: 1200 });
  const r = aggregateVisual([s]).total;
  assert.equal(r.cache_hit.pct, 75);
  assert.equal(r.custo_medio_usd, 0.002);
  assert.equal(r.latencia_ms.p50, 1200);
});

test('regressão e comparação entre rodadas', () => {
  const a = { adequacao_visual: { pct: 60 }, imagens_incorretas_publicadas: 0, sem_direito_publicadas: 2, fatos_sem_evidencia: 0, checks: { capa: { pct: 100 } } };
  const b = { adequacao_visual: { pct: 50 }, imagens_incorretas_publicadas: 1, sem_direito_publicadas: 2, fatos_sem_evidencia: 0, checks: { capa: { pct: 100 } } };
  assert.equal(visualRegressions(b, a).length, 2);
  assert.equal(compareVisual(a, b).adequacao_visual.delta, -10);
});

test('dHash: mesma imagem recortada fica perto, imagem diferente fica longe', async () => {
  const grad = await sharp(Buffer.from(Array.from({ length: 64 * 64 * 3 }, (_, i) => (i % 192))), { raw: { width: 64, height: 64, channels: 3 } }).png().toBuffer();
  const crop = await sharp(grad).extract({ left: 1, top: 1, width: 62, height: 62 }).jpeg().toBuffer();
  const other = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#808080' } })
    .composite([{ input: Buffer.from('<svg width="64" height="64"><rect x="32" width="32" height="64" fill="#fff"/></svg>') }]).png().toBuffer();
  const [h1, h2, h3] = await Promise.all([grad, crop, other].map(dhash));
  assert.match(h1, /^[0-9a-f]{16}$/);
  assert.ok(hamming(h1, h2) <= 6, `recorte ${hamming(h1, h2)}`);
  assert.ok(hamming(h1, h3) > 6, `diferente ${hamming(h1, h3)}`);
});

test('corpus: estratificado por nicho, determinístico, sem oferta e com casos sem visual', () => {
  const niches = ['games', 'filmes', 'animes', 'cultura_pop', 'tech_ai'];
  const rows = [];
  let id = 1;
  for (const n of niches) {
    for (let i = 0; i < 30; i++) rows.push({ id: id++, niche: n, title: `Notícia ${i}`, html: i % 3 ? '<p>Vendeu 10, 20 e 30 mil.</p>' : '<p>Sem números.</p>' });
  }
  rows.push({ id: 999, niche: 'games', title: 'Cupom de desconto na Steam', html: '<p>1 2 3</p>' });
  const m = selectCorpus(rows, { target: 110 });
  assert.equal(m.total, 110);
  assert.ok(niches.every((n) => m.por_nicho[n] >= 18));
  assert.ok(!m.items.some((i) => i.id === '999'));
  assert.ok(niches.every((n) => m.items.filter((i) => i.niche === n && i.estrato === 'sem_visual').length >= 4));
  assert.deepEqual(selectCorpus([...rows].reverse(), { target: 110 }).items.map((i) => i.id).sort(), m.items.map((i) => i.id).sort());
});

test('avaliação humana às cegas: ficha não revela a rodada e resumo separa por rodada', () => {
  const { list, key } = buildSheet([
    { modo: 'atual', itens: [{ id: 1, niche: 'games', title: 'A <b>', url: 'https://x.com/a.jpg' }, { id: 2, niche: 'games', url: '' }] },
    { modo: 'agente', itens: [{ id: 1, niche: 'games', url: 'https://x.com/b.jpg' }] },
  ]);
  assert.equal(list.length, 1);
  assert.equal(list[0].capas.length, 2);
  const html = renderHtml(list);
  assert.ok(!/atual|agente/.test(html));
  assert.ok(html.includes('A &lt;b&gt;'));
  const [f1, f2] = list[0].capas.map((c) => c.ficha);
  const s = summarize({ [f1]: { nota: 5, flags: ['generica', 'inventada'] }, [f2]: { nota: 2, flags: [] }, zz: { nota: 4 } }, key);
  const r1 = s[key[f1].rodada];
  assert.equal(r1.porId['1'].nota, 5);
  assert.deepEqual(r1.porId['1'].flags, ['generica']);
  assert.equal(r1.resumo.boas_pct, 100);
});

test('crédito e licença no texto (banco sem colunas cover_*) e página de origem derivada do endereço', () => {
  assert.deepEqual(creditFromText('<p>x</p><p><em>Imagem: Fulano, Beltrano / Wikimedia Commons, CC BY-SA 4.0</em></p>'),
    { credit: 'Fulano, Beltrano / Wikimedia Commons', license: 'CC BY-SA 4.0' });
  assert.deepEqual(creditFromText('<p><em>Imagem: Fulano / Flickr (Openverse), BY 2.0</em></p>').license, 'BY 2.0');
  assert.deepEqual(creditFromText('<p><em>Imagem: Team Cherry (divulgação)</em></p>'), { credit: 'Team Cherry (divulgação)', license: '' });
  assert.equal(sourcePageFromUrl('https://upload.wikimedia.org/wikipedia/commons/thumb/9/90/Nubank_App.jpg/1280px-Nubank_App.jpg'),
    'https://commons.wikimedia.org/wiki/File:Nubank_App.jpg');
  assert.equal(sourcePageFromUrl('https://upload.wikimedia.org/wikipedia/commons/a/a6/Netflix_Wii_Disc.jpg'), 'https://commons.wikimedia.org/wiki/File:Netflix_Wii_Disc.jpg');
  assert.equal(sourcePageFromUrl('https://live.staticflickr.com/128/349761776_30ca09460b_b.jpg'), 'https://www.flickr.com/photo.php?id=349761776');
  assert.equal(sourcePageFromUrl('https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1091500/header.jpg'), 'https://store.steampowered.com/app/1091500/');
  assert.equal(sourcePageFromUrl('https://image.tmdb.org/t/p/original/x.jpg'), '');
  const s = scoreVisual({ ...base, cover_url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/90/A.jpg/1280px-A.jpg',
    html: '<p>x</p><p><em>Imagem: Fulano / Wikimedia Commons, CC BY 4.0</em></p>' });
  assert.equal(s.source, 'commons');
  assert.equal(s.checks.direito, true);
  assert.equal(scoreVisual({ ...base, cover_url: 'https://images.rawpixel.com/a.jpg', cover_credit: 'X' }).motivo_direito, 'fonte_desconhecida');
});

test('identidade pelos metadados da fonte: nome do assunto no crédito, na página ou no arquivo', () => {
  const commons = { cover_url: 'https://upload.wikimedia.org/wikipedia/commons/9/97/Quentin_Tarantino_C%C3%A9sars_2011.jpg', cover_credit: 'Georges Biard' };
  assert.equal(identityByMetadata('Quentin Tarantino', commons), true);
  assert.equal(identityByMetadata('Deborah Secco', { cover_credit: 'Deborah Secco — Commons', cover_source_url: '' }), true);
  assert.equal(identityByMetadata('Deborah Secco', { cover_credit: 'Fulano', cover_source_url: 'https://commons.wikimedia.org/wiki/File:Deborah_Secco_2019.jpg' }), true);
  assert.equal(identityByMetadata('Taylor Swift', { cover_credit: 'Travis Kelce (Commons)' }), false);
  assert.equal(identityByMetadata('Xuxa', { cover_credit: 'Xuxa' }), false, 'nome curto demais não prova nada');
  assert.equal(identityByMetadata('Ana', { cover_credit: 'Banana' }), false);
});

test('capa adequada olha só a capa: blocos A2UI reprovados não derrubam a capa', () => {
  const item = { niche: 'games', title: 'X', html: '', blocks: [], cover_url: 'https://upload.wikimedia.org/wikipedia/commons/a/a6/X.jpg',
    cover_credit: 'Autor', cover_license: 'CC BY-SA 4.0', cover_source_url: 'https://commons.wikimedia.org/wiki/File:X.jpg' };
  const ok = scoreVisual(item, { opens: true, width: 1600, height: 900, vision: { identidade: true, relevancia: true } });
  assert.equal(ok.adequada_capa, true);
  assert.deepEqual(ok.falhas_capa, []);
  const small = scoreVisual(item, { opens: true, width: 460, height: 215, vision: { identidade: true, relevancia: true } });
  assert.equal(small.adequada_capa, false);
  assert.deepEqual(small.falhas_capa, ['resolucao']);
  const agg = aggregateVisual([ok, small]);
  assert.equal(agg.total.adequacao_capa.ok, 1);
  assert.equal(agg.total.adequacao_capa.de, 2);
  assert.equal(checkVisualTargets(agg.total).adequacao_capa, false);
});
