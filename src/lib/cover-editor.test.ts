import { test } from 'node:test';
import assert from 'node:assert/strict';
import { H, W, applyPreset, box, hit, visibleCredits, type Layer } from './cover-editor.ts';

const mk = (id: string, iw = 1600, ih = 900, extra: Partial<Layer> = {}): Layer => ({
  id, src: 'data:', iw, ih, x: W / 2, y: H / 2, scale: 1, fade: 'none', opacity: 1, c: `cred ${id}`, l: '', s: '', label: id, ...extra,
});

test('box: scale 1 cobre a arte inteira', () => {
  const b = box(mk('a', 1000, 1000));
  assert.ok(b.w >= W && b.h >= H);
  assert.equal(b.left + b.w / 2, W / 2);
});

test('hit: pega a camada de cima e respeita a fatia', () => {
  const a = mk('a');
  const b = mk('b', 1600, 900, { clip: { x: 600, w: 600 } });
  assert.equal(hit([a, b], 100, 100)?.id, 'a');
  assert.equal(hit([a, b], 900, 100)?.id, 'b');
  assert.equal(hit([a, b], -50, 100), undefined);
});

test('single: só a primeira aparece', () => {
  const out = applyPreset('single', [mk('a'), mk('b')]);
  assert.deepEqual(out.map((l) => l.opacity), [1, 0]);
});

test('split: até 3 fatias que cobrem a altura', () => {
  const out = applyPreset('split', [mk('a'), mk('b'), mk('c'), mk('d')]);
  assert.equal(out.filter((l) => l.clip).length, 3);
  assert.equal(out[3].opacity, 0);
  for (const l of out.slice(0, 3)) {
    const b = box(l);
    assert.ok(b.h >= H - 0.5 && b.w >= l.clip!.w - 0.5);
  }
});

test('poster: principal por cima, no centro, dissolvendo; lados opostos', () => {
  const out = applyPreset('poster', [mk('main'), mk('l'), mk('r')]);
  const top = out[out.length - 1];
  assert.equal(top.id, 'main');
  assert.equal(top.fade, 'both');
  assert.equal(top.x, W / 2);
  const l = out.find((x) => x.id === 'l')!;
  const r = out.find((x) => x.id === 'r')!;
  assert.ok(l.x < W / 2 && l.fade === 'right');
  assert.ok(r.x > W / 2 && r.fade === 'left');
});

test('poster com uma foto só ocupa tudo sem degradê', () => {
  const [only] = applyPreset('poster', [mk('a')]);
  assert.equal(only.fade, 'none');
});

test('visibleCredits: ignora escondidas e repete crédito só uma vez', () => {
  const out = visibleCredits([mk('a'), mk('b', 1, 1, { c: 'cred a' }), mk('c', 1, 1, { opacity: 0 })]);
  assert.deepEqual(out.map((c) => c.c), ['cred a']);
});

test('logoQuery: pedido de logos vira busca por marca', async () => {
  const { logoQuery } = await import('./cover-editor.ts');
  assert.equal(logoQuery('Logos da Amazon, do Google, Facebook e Netflix'), 'Amazon logo + Google logo + Facebook logo + Netflix logo');
  assert.equal(logoQuery('praia ao pôr do sol'), '');
});

test('brandsIn/withoutBrands: acha marcas em minúscula sem pegar palavra comum', async () => {
  const { brandsIn, withoutBrands } = await import('./cover-editor.ts');
  assert.deepEqual(brandsIn('coloque os apps no celular: ifood, uber e wellhub'), ['iFood', 'Uber', 'Wellhub']);
  assert.deepEqual(brandsIn('no max 3 pessoas, meta de x vendas'), []);
  assert.deepEqual(brandsIn('Uber Eats e Netflix'), ['Uber Eats', 'Netflix']);
  assert.equal(withoutBrands('apps ifood e uber'), 'apps generic app e generic app');
});

test('projeto: ida e volta guarda posição e fotos por URL, recusa lixo', async () => {
  const { toProject, cleanProject, projectUrlFor } = await import('./cover-editor.ts');
  const look = { bg: 'blur' as const, shade: true, tone: 'frio' as const };
  const a = mk('a', 1600, 900, { url: 'https://img.popcrash.com.br/x.jpg', x: 300, scale: 1.4, fade: 'both' });
  const b = mk('b'); // sem URL (arquivo ainda não subido): fica de fora
  const p = toProject([a, b], look);
  assert.equal(p.layers.length, 1);
  assert.equal(p.layers[0].x, 300);
  assert.equal(p.layers[0].fade, 'both');
  assert.deepEqual(cleanProject(JSON.parse(JSON.stringify(p))), p);
  assert.equal(cleanProject({ v: 1, layers: [{ url: 'javascript:alert(1)' }] }), null);
  assert.equal(cleanProject({ v: 2, layers: [] }), null);
  const base = 'https://img.popcrash.com.br';
  assert.equal(projectUrlFor(`${base}/admin/285-1797369468528-ab12cd34.jpg`, base), `${base}/admin/285-1797369468528-ab12cd34.json`);
  assert.equal(projectUrlFor(`${base}/capas/x.jpg`, base), null);
  assert.equal(projectUrlFor('https://evil.com/admin/1-2-ab12cd34.jpg', base), null);
});

test('separar capa montada: fatias sem faixa e créditos', async () => {
  const { stripRects, splitCredits } = await import('./cover-editor.ts');
  const r = stripRects(3, 1200);
  assert.deepEqual(r.map((p) => p.x), [0, 402, 804]);
  assert.equal(r[2].x + r[2].w, 1200);
  assert.deepEqual(splitCredits('Steam, TMDB e Commons', 3), ['Steam', 'TMDB', 'Commons']);
  assert.deepEqual(splitCredits('Steam e TMDB', 3), ['Steam e TMDB', 'Steam e TMDB', 'Steam e TMDB']);
});
