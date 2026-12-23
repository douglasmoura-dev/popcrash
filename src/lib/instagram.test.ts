import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cronAutorizado } from './cron-auth.ts';
import { ajustaLegenda, ehReel, legendaPadrao, lerSelecao, limpaFotos, MAX_FOTOS, MAX_LEGENDA, precisaRenovar, problemaDaSelecao } from './instagram-core.ts';

test('Instagram: legenda padrão com título, chamada para a bio, crédito e hashtags do nicho', () => {
  const l = legendaPadrao({ title: 'GTA 6 <b>atrasa</b>', excerpt: 'Rockstar confirma', niche: 'games' }, [{ url: 'https://a/1.jpg', credito: 'Rockstar' }, { url: 'https://a/2.jpg', credito: 'Rockstar' }, { url: 'https://a/3.jpg', credito: 'TMDB' }]);
  assert.match(l, /^GTA 6 atrasa\n\nRockstar confirma\n\n/);
  assert.match(l, /link da bio/);
  assert.match(l, /📸 Rockstar e TMDB/);
  assert.match(l, /#popcrash #games/);
});

test('Instagram: legenda corta em 2200 e no máximo 30 hashtags', () => {
  assert.ok(ajustaLegenda('palavra '.repeat(600)).length <= MAX_LEGENDA);
  const tags = Array.from({ length: 40 }, (_, i) => `#t${i}`).join(' ');
  assert.equal((ajustaLegenda(tags).match(/#/g) ?? []).length, 30);
});

test('Instagram: fotos só https, sem repetir, até 10', () => {
  const fotos = [{ url: 'http://x/a.jpg' }, { url: 'https://x/a.jpg' }, { url: 'https://x/a.jpg' }, ...Array.from({ length: 15 }, (_, i) => ({ url: `https://x/${i}.jpg`, credito: 'c' }))];
  const out = limpaFotos(fotos);
  assert.equal(out.length, MAX_FOTOS);
  assert.equal(out[0].url, 'https://x/a.jpg');
  assert.deepEqual(limpaFotos([{ url: 'javascript:alert(1)' }]), []);
});

test('Instagram: seleção lida com padrão seguro e problemas claros', () => {
  const s = lerSelecao({ ativo: 'sim', enquadrar: 'qualquer', fotos: null });
  assert.equal(s.ativo, false);
  assert.equal(s.enquadrar, 'preencher');
  assert.equal(problemaDaSelecao(s), 'escolha pelo menos uma foto');
  assert.equal(problemaDaSelecao(lerSelecao({ ativo: true, fotos: [{ url: 'https://x/a.jpg' }], legenda: 'oi' })), null);
});

test('Instagram: renova o token quando faltam menos de 50 dias', () => {
  const agora = Date.UTC(2026, 11, 16);
  assert.equal(precisaRenovar(new Date(agora + 59 * 86_400_000), agora), false);
  assert.equal(precisaRenovar(new Date(agora + 40 * 86_400_000), agora), true);
  assert.equal(precisaRenovar(null, agora), false);
});

test('Instagram: Reel é um vídeo sozinho, só do nosso armazenamento', () => {
  const v = { url: 'https://img.popcrash.com.br/reels/2026-12-24-590.mp4', credito: 'Steam' };
  const sel = (fotos: unknown[]) => lerSelecao({ ativo: true, fotos, legenda: 'oi' });
  assert.equal(ehReel(sel([v])), true);
  assert.equal(problemaDaSelecao(sel([v])), null);
  assert.match(problemaDaSelecao(sel([v, { url: 'https://x/a.jpg' }])) ?? '', /sozinho/);
  assert.match(problemaDaSelecao(sel([{ url: 'https://outro.com/reels/a.mp4' }])) ?? '', /armazenamento/);
  assert.match(problemaDaSelecao(sel([{ url: `${v.url}?x=1` }])) ?? '', /armazenamento/);
  assert.equal(ehReel(sel([{ url: 'https://x/a.jpg' }])), false);
  assert.match(problemaDaSelecao(sel([{ url: v.url.replace('.mp4', '-sem-voz.mp4') }])) ?? '', /sem a voz Aria/);
});

test('Cron: só entra com o segredo certo e longo', () => {
  const req = (a: string | null) => ({ headers: { get: () => a } });
  const antes = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'a'.repeat(32);
  assert.equal(cronAutorizado(req(`Bearer ${'a'.repeat(32)}`)), true);
  assert.equal(cronAutorizado(req(`Bearer ${'b'.repeat(32)}`)), false);
  assert.equal(cronAutorizado(req(null)), false);
  process.env.CRON_SECRET = 'curto';
  assert.equal(cronAutorizado(req('Bearer curto')), false);
  if (antes === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = antes;
});
