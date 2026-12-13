import test from 'node:test';
import assert from 'node:assert/strict';
import { visualRequest, requestKey, candidate, rightsFor, canPublish, verdict, resolvedImage, ledger } from './contracts.mjs';

test('pedido visual normaliza padrões por finalidade', () => {
  const r = visualRequest({ entity: { name: 'Grand Theft Auto VI', kind: 'game' }, purpose: 'cover' });
  assert.equal(r.framing, 'wide');
  assert.equal(r.ratio, '16:9');
  assert.equal(r.minWidth, 1200);
  assert.equal(r.constraints.allowAi, false);
  assert.throws(() => visualRequest({ entity: { name: ' ' } }), /sem entidade/);
});

test('pedido não aceita valores fora da lista nem texto perigoso', () => {
  const r = visualRequest({ entity: { name: 'X<script>', kind: 'hack', version: 'v2' }, purpose: 'nada', count: 99, ratio: '9:99' });
  assert.equal(r.entity.kind, 'concept');
  assert.equal(r.purpose, 'inline');
  assert.equal(r.count, 8);
  assert.equal(r.ratio, '16:9');
  assert.ok(!r.entity.name.includes('<'));
});

test('chave do pedido ignora acento e caixa', () => {
  const a = visualRequest({ entity: { name: 'Pokémon Legends: Z-A', kind: 'game' }, purpose: 'cover' });
  const b = visualRequest({ entity: { name: 'pokemon legends z a', kind: 'game' }, purpose: 'cover' });
  assert.equal(requestKey(a), requestKey(b));
});

test('candidato exige https e fonte conhecida', () => {
  assert.equal(candidate({ url: 'http://x.com/a.jpg', source: 'steam' }), null);
  assert.equal(candidate({ url: 'https://x.com/a.jpg', source: 'google' }), null);
  assert.equal(candidate({ url: 'https://x.com/a.jpg', source: 'steam' }).rights, 'press_kit');
});

test('direitos: imagem pública sem licença livre não é licenciada', () => {
  assert.equal(rightsFor('commons', 'CC BY-SA 4.0'), 'licensed');
  assert.equal(rightsFor('commons', 'Fair use'), 'unknown');
  assert.equal(rightsFor('openverse', ''), 'unknown');
  assert.equal(rightsFor('steam', '', 'revoked'), 'revoked');
});

test('publicar exige crédito e página de origem', () => {
  const c = candidate({ url: 'https://a.b/c.jpg', source: 'commons', license: 'CC0', credit: 'Fulano / Wikimedia Commons', sourcePage: 'https://commons.wikimedia.org/wiki/File:C.jpg' });
  assert.equal(canPublish(c), true);
  assert.equal(canPublish({ ...c, sourcePage: '' }), false);
  assert.equal(canPublish({ ...c, rights: 'unknown' }), false);
  assert.equal(canPublish({ rights: 'ai_illustration', credit: 'foto' }), false);
  assert.equal(canPublish({ rights: 'ai_illustration', credit: 'Ilustração gerada por IA / PopCrash' }), true);
});

test('veredito bloqueia quando identidade ou direito falha', () => {
  const v = verdict({ identity: { pass: false, method: 'vision', score: 0.2 }, resolution: { pass: true, method: 'rule', score: 1 } });
  assert.equal(v.ok, false);
  assert.equal(verdict({ framing: { pass: true, method: 'rule', score: 0.8 }, rights: { pass: true, method: 'rule' } }).ok, true);
});

test('imagem resolvida não sai sem direito e marca ilustração', () => {
  assert.equal(resolvedImage({ url: 'https://a/b.jpg', rights: 'unknown' }), null);
  const img = resolvedImage({ url: 'https://img.popcrash.com.br/x.jpg', rights: 'ai_illustration', credit: 'Ilustração gerada por IA / PopCrash', width: 1600, height: 900 }, 'Conceito');
  assert.equal(img.ilustracao, true);
  assert.equal(img.alt, 'Conceito');
});

test('ledger soma custo e respeita orçamento', () => {
  const l = ledger();
  l.add('externalCalls', 3);
  l.add('visionCalls', 1, 0.0004);
  assert.equal(l.over({ maxExternalCalls: 3, maxVisionCalls: 3 }), true);
  assert.equal(l.canVision({ maxVisionCalls: 1 }), false);
  assert.equal(l.over({ maxExternalCalls: 4, maxVisionCalls: 0 }), false, 'sem visão a busca continua');
  assert.equal(l.snapshot().usd, 0.0004);
});

test('licenças: BY/BY-SA e domínio público sim; ND/NC não', () => {
  for (const l of ['CC0', 'BY 4.0', 'BY-SA 3.0', 'domínio público', 'Public domain', 'PDM', 'CC BY-SA 4.0']) assert.equal(rightsFor('openverse', l), 'licensed', l);
  for (const l of ['CC BY-ND 4.0', 'BY-NC 2.0', 'BY-NC-SA 4.0', 'All rights reserved']) assert.equal(rightsFor('openverse', l), 'unknown', l);
});
