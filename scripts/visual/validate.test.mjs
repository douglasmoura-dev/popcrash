import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { visualRequest, candidate, ledger } from './contracts.mjs';
import { validate, namedPerson, dhash, phash, hamming, identityByText, keptArea, analyze } from './validate.mjs';
import { loadClip } from './clip.mjs';

// Imagens sintéticas: "foto" = ruído com blocos (nítida, muita informação).
async function photo(w = 1600, h = 900, seed = 1) {
  const raw = Buffer.alloc(w * h * 3);
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const blocks = Array.from({ length: 64 }, () => [rnd() * 255, rnd() * 255, rnd() * 255]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const b = blocks[(Math.floor(y / (h / 8)) * 8 + Math.floor(x / (w / 8))) % 64];
    const n = rnd() * 60 - 30;
    const i = (y * w + x) * 3;
    raw[i] = Math.max(0, Math.min(255, b[0] + n)); raw[i + 1] = Math.max(0, Math.min(255, b[1] + n)); raw[i + 2] = Math.max(0, Math.min(255, b[2] + n));
  }
  return sharp(raw, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 90 }).toBuffer();
}
const flat = (w = 1600, h = 900) => sharp({ create: { width: w, height: h, channels: 3, background: '#ffffff' } })
  .composite([{ input: { create: { width: 300, height: 300, channels: 3, background: '#d00' } }, left: 650, top: 300 }]).png().toBuffer();

const req = (over = {}) => visualRequest({ entity: { name: 'Grand Theft Auto VI', kind: 'game' }, context: { title: 'GTA 6 é adiado para 2026' }, purpose: 'cover', ...over });
const steam = (over = {}) => candidate({
  url: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1/header.jpg', source: 'steam',
  sourcePage: 'https://store.steampowered.com/app/1', credit: 'Rockstar (divulgação / Steam)', title: 'Grand Theft Auto VI', query: 'GTA 6', ...over,
});
const commons = (over = {}) => candidate({
  url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/GTA_VI_trailer.jpg', source: 'commons', license: 'CC BY-SA 4.0',
  sourcePage: 'https://commons.wikimedia.org/wiki/File:GTA_VI_trailer.jpg', credit: 'Fulano / Wikimedia Commons', title: 'GTA VI trailer', ...over,
});

let PHOTO;
test.before(async () => { PHOTO = await photo(); });
const fetchOk = () => async () => PHOTO;

test('hashes: cópia redimensionada fica perto, imagem diferente fica longe', async () => {
  const other = await photo(1600, 900, 99);
  const copy = await sharp(PHOTO).resize(800).jpeg({ quality: 60 }).toBuffer();
  assert.match(await phash(PHOTO), /^[0-9a-f]{16}$/);
  assert.ok(hamming(await phash(PHOTO), await phash(copy)) <= 6);
  assert.ok(hamming(await dhash(PHOTO), await dhash(copy)) <= 6);
  assert.ok(hamming(await phash(PHOTO), await phash(other)) > 16);
  assert.equal(hamming('ab', 'abc'), Infinity);
  assert.equal(hamming('ff', '00'), 8);
});

test('oficial com o nome certo passa só por regra, sem visão', async () => {
  let asked = 0;
  const l = ledger();
  const v = await validate(steam(), req(), { fetchImage: fetchOk(), vision: async () => { asked++; return true; }, ledger: l });
  assert.equal(v.ok, true, JSON.stringify(v.checks));
  assert.equal(v.checks.identity.method, 'rule');
  assert.equal(asked, 0);
  assert.equal(v.width, 1600);
  assert.match(v.phash, /^[0-9a-f]{16}$/);
  assert.ok(Buffer.isBuffer(v.bytes));
  assert.ok(!JSON.stringify(v).includes('"bytes"'));
  assert.equal(l.snapshot().externalCalls, 1);
});

test('sequência errada (GTA V para GTA 6) bloqueia sem baixar', async () => {
  let fetched = 0;
  const v = await validate(steam({ title: 'Grand Theft Auto V: Premium Edition' }), req(), { fetchImage: async () => { fetched++; return PHOTO; } });
  assert.equal(v.ok, false);
  assert.equal(v.checks.identity.pass, false);
  assert.equal(fetched, 0);
});

test('URL fora do host da fonte (ex.: inventada) é recusada na proveniência', async () => {
  const v = await validate(steam({ url: 'https://example.com/gta6.jpg' }), req(), { fetchImage: fetchOk() });
  assert.equal(v.ok, false);
  assert.match(v.checks.provenance.reason, /não é da fonte/);
});

test('direito desconhecido (licença não livre no Commons) não publica', async () => {
  const v = await validate(commons({ license: 'Fair use' }), req(), { fetchImage: fetchOk() });
  assert.equal(v.checks.rights.pass, false);
  assert.equal(v.ok, false);
});

test('banco de imagens recusado quando o pedido não aceita stock', async () => {
  const c = candidate({ url: 'https://images.pexels.com/photos/1/a.jpg', source: 'pexels', sourcePage: 'https://www.pexels.com/photo/1', credit: 'Ana / Pexels', title: 'Grand Theft Auto VI' });
  const v = await validate(c, req({ purpose: 'avatar' }), { fetchImage: fetchOk() });
  assert.equal(v.checks.rights.pass, false);
});

test('pequena demais falha a resolução e diz se é ampliável', async () => {
  const small = await photo(800, 450, 3);
  const v = await validate(steam(), req(), { fetchImage: async () => small });
  assert.equal(v.ok, false);
  assert.match(v.checks.resolution.reason, /800px < 1200px \(ampliável\)/);
});

test('borrada e logo chapado falham qualidade', async () => {
  const blurred = await sharp(PHOTO).blur(25).jpeg().toBuffer();
  const v1 = await validate(steam(), req(), { fetchImage: async () => blurred });
  assert.equal(v1.checks.quality.pass, false, JSON.stringify(v1.checks.quality));
  const v2 = await validate(steam(), req(), { fetchImage: async () => flat() });
  assert.equal(v2.checks.quality.pass, false, JSON.stringify(v2.checks.quality));
  const v3 = await validate(commons({ url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/GTA_VI_logo.png' }), req(), { fetchImage: fetchOk() });
  assert.match(v3.checks.quality.reason, /ícone\/logo/);
});

test('duplicata por pHash (já usada em outra matéria) e por URL', async () => {
  const known = { phashes: [await phash(await sharp(PHOTO).resize(640).toBuffer())] };
  const v = await validate(steam(), req(), { fetchImage: fetchOk(), known: known.phashes });
  assert.equal(v.checks.duplicate.pass, false);
  assert.equal(v.checks.duplicate.method, 'hash');
  const r = req({ constraints: { excludeUrls: [steam().url] } });
  const v2 = await validate(steam(), r, { fetchImage: fetchOk() });
  assert.equal(v2.checks.duplicate.reason, 'url já usada');
});

test('enquadramento: imagem em pé para capa horizontal é recusada', async () => {
  const tall = await photo(1300, 2000, 5);
  const v = await validate(steam(), req(), { fetchImage: async () => tall });
  assert.equal(v.checks.framing.pass, false);
  assert.equal(keptArea(1920, 1080, '16:9'), 1);
  assert.ok(keptArea(1000, 1000, '16:9') < 0.6);
});

test('Commons com nome no título: CLIP decide antes da visão; visão só em dúvida', async () => {
  let asked = 0;
  const vision = async () => { asked++; return true; };
  const sure = { score: async (b, labels) => labels.map((_, i) => (i === 0 ? 0.8 : 0.05)) };
  const v1 = await validate(commons(), req(), { fetchImage: fetchOk(), clip: sure, vision });
  assert.equal(v1.ok, true);
  assert.equal(v1.checks.identity.method, 'clip');
  assert.equal(asked, 0);

  const unsure = { score: async (b, labels) => labels.map((_, i) => (i === 0 ? 0.4 : 0.15)) };
  const l = ledger();
  const v2 = await validate(commons(), req(), { fetchImage: fetchOk(), clip: unsure, vision, ledger: l });
  assert.equal(v2.checks.identity.method, 'vision');
  assert.equal(asked, 1);
  assert.equal(l.snapshot().visionCalls, 1);

  const no = { score: async (b, labels) => labels.map((_, i) => (i === 0 ? 0.1 : 0.3)) };
  const v3 = await validate(commons(), req(), { fetchImage: fetchOk(), clip: no, vision });
  assert.equal(v3.ok, false);
  assert.equal(asked, 1);
});

test('dúvida sem CLIP e visão sem orçamento/erro = recusa (nunca publica na dúvida)', async () => {
  const other = commons({ title: 'Foto de rua em Miami', url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Miami_street.jpg', sourcePage: 'https://commons.wikimedia.org/wiki/File:Miami_street.jpg' });
  const v1 = await validate(other, req(), { fetchImage: fetchOk() });
  assert.equal(v1.ok, false);
  assert.equal(v1.checks.identity.reason, 'identidade não confirmada');

  const l = ledger();
  for (let i = 0; i < 3; i++) l.add('visionCalls');
  let asked = 0;
  const v2 = await validate(commons(), req(), { fetchImage: fetchOk(), vision: async () => { asked++; return true; }, ledger: l });
  assert.equal(asked, 0);
  assert.equal(v2.ok, false);

  const v3 = await validate(commons(), req(), { fetchImage: fetchOk(), vision: async () => { throw new Error('429'); } });
  assert.equal(v3.ok, false);
});

test('sem CLIP nem visão configurados, nome no título do Commons basta (comportamento atual)', async () => {
  const v = await validate(commons(), req(), { fetchImage: fetchOk() });
  assert.equal(v.ok, true, JSON.stringify(v.checks));
  assert.equal(v.checks.identity.score, 0.6);
});

test('arte própria do R2 dispensa identidade', async () => {
  const c = candidate({ url: 'https://img.popcrash.com.br/generic/games-3.jpg', source: 'r2_fallback', credit: 'PopCrash' });
  const v = await validate(c, req(), { fetchImage: fetchOk() });
  assert.equal(v.ok, true, JSON.stringify(v.checks));
  assert.equal(v.checks.identity.method, 'skip');
});

test('identidade por texto: versões e apelidos', () => {
  const e = (name, extra = {}) => ({ name, kind: 'product', aliases: [], ...extra });
  assert.equal(identityByText(e('Galaxy S26', { version: 'Ultra' }), { title: 'Samsung Galaxy S26 Ultra' }), 'match');
  assert.equal(identityByText(e('Galaxy', { version: 'S26' }), { title: 'Samsung Galaxy S24 hands-on' }), 'conflict');
  assert.equal(identityByText(e('Palworld'), { title: 'Palworld 2 announced' }), 'conflict');
  assert.equal(identityByText(e('Palworld'), { title: 'Palworld Deluxe' }), 'match');
  assert.equal(identityByText(e('The Last of Us Part II', { aliases: ['TLOU 2'] }), { title: 'tlou 2 remastered' }), 'match');
  assert.equal(identityByText(e('Zelda'), { title: 'Mario Kart' }), 'unknown');
  assert.equal(identityByText(e('Grand Theft Auto 6'), { title: '', url: 'https://x.org/GTA_VI_key_art.jpg' }), 'match');
});

test('ponto focal fica dentro da imagem', async () => {
  const { focal, width } = await analyze(PHOTO);
  assert.equal(width, 1600);
  assert.ok(focal.x >= 0 && focal.x <= 1 && focal.y >= 0 && focal.y <= 1);
});

test('CLIP é opcional: desligado ou sem pacote devolve null', async () => {
  assert.equal(await loadClip({ enabled: false }), null);
  assert.equal(await loadClip({ enabled: true, importer: async () => { throw new Error('não instalado'); } }), null);
  const fake = {
    pipeline: async () => async (img, labels) => labels.map((label, i) => ({ label, score: i === 0 ? 0.9 : 0.1 / (labels.length - 1) })).reverse(),
    RawImage: { fromBlob: async () => ({}) },
  };
  const clip = await loadClip({ enabled: true, importer: async () => fake });
  assert.deepEqual((await clip.score(Buffer.from('x'), ['a', 'b'])).map((n) => Math.round(n * 10) / 10), [0.9, 0.1]);
});

test('integração com o agente: bytes prontos, known como lista, ledger.canVision e framing detectado', async () => {
  const v0 = await validate(steam(), req(), {});
  assert.match(v0.checks.resolution.reason, /sem bytes nem fetchImage/);
  let asked = 0;
  const l = { ...ledger(), canVision: () => false, add() {}, snapshot: () => ({ visionCalls: 0 }) };
  const v = await validate(commons(), req(), { bytes: PHOTO, known: [], vision: async () => { asked++; return true; }, ledger: l });
  assert.equal(asked, 0);
  assert.equal(v.ok, false);
  assert.equal(v.framing, 'wide');
});

test('pessoa: nome completo no título E na descrição/categoria; visão só confere foto de uma pessoa em destaque', async () => {
  const pessoa = req({ entity: { name: 'Aguinaldo Silva', kind: 'person' }, context: { title: 'Aguinaldo Silva pede desculpas' } });
  const file = (over) => commons({ url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Aguinaldo_Silva_2019.jpg', title: 'File:Aguinaldo Silva 2019.jpg',
    sourcePage: 'https://commons.wikimedia.org/wiki/File:Aguinaldo_Silva_2019.jpg', evidence: 'Retrato do autor · Aguinaldo Silva · Writers from Brazil', ...over });
  let pergunta = '';
  const ask = (ans) => async (_u, q) => { pergunta = q; return ans; };
  const ok = await validate(file(), pessoa, { fetchImage: fetchOk(), vision: ask(true) });
  assert.match(pergunta, /Não tente reconhecer o rosto/);
  assert.match(pergunta, /grupo, reunião/);
  assert.equal(ok.checks.identity.pass, true);
  assert.equal(ok.checks.identity.reason, 'nome no arquivo + foto de pessoa');
  // Foto de grupo/evento: a visão diz NAO e a imagem cai.
  const grupo = await validate(file({ title: 'File:Aguinaldo Silva e elenco na festa.jpg' }), pessoa, { fetchImage: fetchOk(), vision: ask(false) });
  assert.equal(grupo.ok, false);
  assert.equal(grupo.checks.identity.reason, 'visão: não é foto de pessoa');
  // Nome só no título (sem descrição/categoria com o nome completo): volta para a pergunta de identidade completa.
  const semProva = file({ evidence: 'Reunião com parlamentares · Silva' });
  assert.equal(namedPerson(pessoa.entity, semProva), false);
  await validate(semProva, pessoa, { fetchImage: fetchOk(), vision: ask(true) });
  assert.doesNotMatch(pergunta, /Não tente reconhecer/);
  // Nome parcial no título ("Silva") não conta.
  assert.equal(namedPerson(pessoa.entity, file({ url: 'https://upload.wikimedia.org/wikipedia/commons/a/aa/Silva.jpg', title: 'File:Silva.jpg' })), false);
  // Jogo continua com a pergunta de identidade.
  await validate(commons(), req(), { fetchImage: fetchOk(), vision: ask(true) });
  assert.doesNotMatch(pergunta, /Não tente reconhecer/);
});

test('imagem entre 600px e o mínimo: amplia só depois de passar no resto', async () => {
  const small = await photo(800, 450, 7);
  const big = await photo(1600, 900, 7);
  let calls = 0;
  const upscale = async (_b, w) => { calls++; assert.equal(w, 800); return big; };
  const yes = async () => true;
  const v = await validate(commons(), req(), { fetchImage: async () => small, vision: yes, upscale });
  assert.equal(v.ok, true);
  assert.equal(v.upscaled, true);
  assert.equal(v.width, 1600);
  assert.equal(v.checks.resolution.method, 'upscale');
  assert.equal(v.bytes, big);
  // Identidade reprovada: não gasta ampliação.
  const no = await validate(commons(), req(), { fetchImage: async () => small, vision: async () => false, upscale });
  assert.equal(no.ok, false);
  assert.equal(calls, 1);
  // Sem ampliador, ou abaixo do piso: reprova pela resolução.
  assert.equal((await validate(commons(), req(), { fetchImage: async () => small, vision: yes })).checks.resolution.pass, false);
  const tiny = await photo(500, 280, 7);
  assert.equal((await validate(commons(), req(), { fetchImage: async () => tiny, vision: yes, upscale })).checks.resolution.pass, false);
  assert.equal(calls, 1);
  // Ampliação que falha mantém a reprovação.
  const fail = await validate(commons(), req(), { fetchImage: async () => small, vision: yes, upscale: async () => { throw new Error('sem binário'); } });
  assert.equal(fail.ok, false);
  assert.match(fail.checks.resolution.reason, /ampliação falhou/);
});
