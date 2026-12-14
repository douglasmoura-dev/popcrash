import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { analyze, composeCover, directionFor, previewAll, rankDirections, woffToTtf, COVER_DIRECTIONS, SIZES } from './cover-engine.mjs';

const photo = (w, h, seed = 1) => {
  // Foto sintética com estrutura (degradê + formas, borda variada) e um "sujeito" claro à direita.
  const hue = (seed * 47) % 360;
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},60%,20%)"/><stop offset="1" stop-color="hsl(${(hue + 120) % 360},50%,55%)"/></linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/><rect x="0" y="${h * 0.7}" width="${w * 0.4}" height="${h * 0.3}" fill="#2a5"/><rect x="${w * 0.1}" y="0" width="${w * 0.15}" height="${h * 0.25}" fill="#a52"/>
    <circle cx="${w * 0.75}" cy="${h * 0.4}" r="${h * 0.2}" fill="#f2c9a0"/></svg>`)).jpeg().toBuffer();
};
const studio = () => sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="1000"><rect width="100%" height="100%" fill="#f4f4f4"/><rect x="450" y="350" width="500" height="300" rx="60" fill="#1d1f24"/></svg>')).jpeg().toBuffer();
const asset = (buf, extra = {}) => ({ buf, rights: 'press_kit', credit: 'Steam', sourcePage: 'https://store.steampowered.com/app/1', ...extra });
const md5 = (b) => createHash('md5').update(b).digest('hex');
// Diferença média por canal entre duas imagens na mesma região.
async function diff(a, b, region) {
  const [x, y] = await Promise.all([a, b].map((img) => sharp(img).extract(region).raw().toBuffer()));
  let d = 0;
  for (let i = 0; i < x.length; i++) d += Math.abs(x[i] - y[i]);
  return d / x.length;
}

test('direção por regra: quantidade, tipo, nicho e título', () => {
  assert.equal(rankDirections({ title: 'Switch 2 x PS5: qual vende mais' }, [{ kind: 'product' }, { kind: 'product' }], [{}, {}])[0], 'comparison');
  assert.equal(rankDirections({ title: 'Elenco de One Piece' }, [], [{}, {}, {}])[0], 'collage');
  assert.equal(rankDirections({ title: 'Pedro Pascal fala de The Last of Us' }, [{ kind: 'person' }], [{}])[0], 'character');
  assert.equal(rankDirections({ niche: 'tech_ai', title: 'OpenAI lança modelo' }, [{ kind: 'company' }], [{}])[0], 'tech');
  assert.equal(rankDirections({ niche: 'games' }, [{ kind: 'game' }], [{}])[0], 'cinematic');
  assert.equal(rankDirections({}, [], [{ plainBg: [244, 244, 244] }])[0], 'product');
  assert.deepEqual(rankDirections({}, [], [{ rights: 'ai_illustration' }]), ['ai_concept']);
  assert.ok(!rankDirections({}, [{ kind: 'game' }], [{ rights: 'press_kit' }]).includes('ai_concept'), 'IA nunca é escolhida para foto real');
});

test('não repete as duas últimas direções quando há alternativa', () => {
  const post = { niche: 'games' }, ents = [{ kind: 'game' }];
  assert.equal(directionFor(post, ents, { recent: [] }), 'cinematic');
  assert.equal(directionFor(post, ents, { recent: ['cinematic'] }), 'character');
  assert.equal(directionFor(post, ents, { recent: ['cinematic', 'character'] }), 'minimal');
});

test('ponto focal acompanha o sujeito e fundo liso é detectado', async () => {
  const a = await analyze(await photo(1600, 900));
  assert.ok(a.focal.x > 0.5, `focal x ${a.focal.x}`);
  assert.equal(a.plainBg, null);
  const b = await analyze(await studio());
  assert.ok(b.plainBg, 'estúdio com fundo liso');
  const c = await analyze(await photo(1600, 900), { focal: { x: 0.1, y: 0.2 } });
  assert.deepEqual(c.focal, { x: 0.1, y: 0.2 }, 'foco vindo do validador/biblioteca é respeitado');
});

test('todas as direções geram main e mobile nos tamanhos certos', async () => {
  const p = await photo(1600, 900);
  const three = [asset(p), asset(await photo(1400, 1000, 7)), asset(await photo(1300, 1300, 9))];
  for (const direction of COVER_DIRECTIONS) {
    const assets = direction === 'ai_concept' ? [asset(p, { rights: 'ai_illustration', credit: 'Ilustração gerada por IA / PopCrash' })]
      : direction === 'product' ? [asset(await studio())] : direction === 'comparison' || direction === 'collage' ? three : [asset(p)];
    const out = await composeCover({ direction, assets, title: 't', seed: 3, sizes: ['main', 'mobile'] });
    for (const size of ['main', 'mobile']) {
      const m = await sharp(out[size]).metadata();
      assert.deepEqual([m.width, m.height], SIZES[size], `${direction} ${size}`);
      assert.equal(m.format, 'jpeg');
    }
    assert.equal(out.spec.direction, direction);
  }
});

test('determinística: mesma entrada e semente = mesma capa; semente nova = variação', async () => {
  const p = await photo(1600, 900);
  const a = await composeCover({ direction: 'cinematic', assets: [asset(p)], seed: 11 });
  const b = await composeCover({ direction: 'cinematic', assets: [asset(p)], seed: 11 });
  const c = await composeCover({ direction: 'cinematic', assets: [asset(p)], seed: 12 });
  assert.equal(md5(a.main), md5(b.main));
  assert.notEqual(md5(a.main), md5(c.main));
  assert.equal(a.spec.id, b.spec.id);
});

test('recusa imagem sem direito comprovado e marca IA sempre', async () => {
  const p = await photo(1600, 900);
  await assert.rejects(composeCover({ direction: 'cinematic', assets: [{ buf: p, rights: 'unknown', credit: 'x', sourcePage: 'https://a.b' }] }), /direito/);
  await assert.rejects(composeCover({ direction: 'cinematic', assets: [{ buf: p, rights: 'press_kit', credit: '' }] }), /direito/);
  await assert.rejects(composeCover({ direction: 'ai_concept', assets: [asset(p)] }), /ai_concept/);
  const ai = await composeCover({ direction: 'cinematic', assets: [asset(p, { rights: 'ai_illustration', credit: 'Ilustração gerada por IA / PopCrash' })] });
  assert.equal(ai.spec.label, 'ai', 'IA em qualquer direção leva selo');
});

test('produto em estúdio sai recortado (nada do fundo do estúdio sobra)', async () => {
  const out = await composeCover({ direction: 'product', assets: [asset(await studio())], seed: 1 });
  assert.equal(out.spec.assets[0].cutout, true);
  // O estúdio é cinza claro (#f4f4f4). Depois do recorte, pixel cinza claro neutro não pode sobrar na capa.
  const { data, info } = await sharp(out.main).raw().toBuffer({ resolveWithObject: true });
  let studioPx = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    if (r > 225 && g > 225 && b > 225 && Math.max(r, g, b) - Math.min(r, g, b) < 12) studioPx++;
  }
  assert.ok(studioPx / (info.width * info.height) < 0.002, `sobrou fundo de estúdio: ${studioPx} px`);
  // O produto (retângulo escuro) continua lá: o centro do objeto é escuro e não foi apagado.
  const { dominant } = await sharp(out.main).stats();
  assert.ok(dominant.r < 120 && dominant.g < 120, 'capa dominada por fundo escuro/produto');
});

test('previewAll devolve as direções adequadas com uma recomendada', async () => {
  const list = await previewAll({ post: { title: 'Pedro Pascal', niche: 'filmes' }, entities: [{ kind: 'person' }], assets: [asset(await photo(1600, 900))] });
  assert.equal(list[0].direction, 'character');
  assert.equal(list.filter((x) => x.recommended).length, 1);
  assert.ok(list.every((x) => x.preview && !x.error));
  const again = await previewAll({ post: { title: 'Pedro Pascal', niche: 'filmes' }, entities: [{ kind: 'person' }], assets: [asset(await photo(1600, 900))], only: 'character', seeds: { character: 1 } });
  assert.equal(again.length, 1, 'regeneração seletiva: só a direção pedida');
  assert.notEqual(md5(again[0].preview), md5(list[0].preview));
});

test('imagem em tons de cinza não quebra a análise nem o recorte', async () => {
  const gray = await sharp(await studio()).grayscale().toColourspace('b-w').jpeg().toBuffer();
  assert.equal((await sharp(gray).metadata()).channels, 1);
  const a = await analyze(gray);
  assert.ok(a.plainBg, 'fundo liso detectado em cinza');
  const out = await composeCover({ direction: 'product', assets: [asset(gray)], seed: 2 });
  assert.equal(out.spec.assets[0].cutout, true);
});

test('selo de IA é gravado nos pixels (canto superior esquerdo) e só lá', async () => {
  const p = await photo(1600, 900);
  const real = await composeCover({ direction: 'cinematic', assets: [asset(p)], seed: 5 });
  const ai = await composeCover({ direction: 'cinematic', assets: [asset(p, { rights: 'ai_illustration', credit: 'Ilustração gerada por IA / PopCrash' })], seed: 5 });
  assert.ok(await diff(real.main, ai.main, { left: 26, top: 26, width: 300, height: 40 }) > 20, 'selo não apareceu');
  assert.ok(await diff(real.main, ai.main, { left: 400, top: 200, width: 400, height: 300 }) < 1, 'o resto da capa deve ser igual');
});

test('og leva o título (fonte da marca) e preview sai em 600x315', async () => {
  const woff = createRequire(import.meta.url).resolve('@fontsource/barlow-condensed/files/barlow-condensed-latin-800-italic.woff');
  const font = join(tmpdir(), 'barlow-test.ttf');
  await writeFile(font, await woffToTtf(await readFile(woff)));
  const out = await composeCover({ direction: 'cinematic', assets: [asset(await photo(1600, 900))], title: 'Título de teste', seed: 4, sizes: ['main', 'og', 'preview'], titleFont: font });
  assert.deepEqual([(await sharp(out.preview).metadata()).width, (await sharp(out.preview).metadata()).height], SIZES.preview);
  assert.ok(await diff(out.main, out.og, { left: 0, top: 300, width: 1200, height: 300 }) > 2, 'og sem título');
});

test('aceita todos os direitos publicáveis com crédito', async () => {
  const p = await photo(1600, 900);
  for (const rights of ['licensed', 'press_kit', 'stock', 'own']) {
    const out = await composeCover({ direction: 'minimal', assets: [asset(p, { rights })], seed: 1 });
    assert.equal(out.spec.assets[0].rights, rights);
    assert.equal(out.spec.label, null);
  }
});

test('colagem em fusão: com 3 fotos a pessoa vai ao centro e as bordas se dissolvem (sem emenda dura)', async () => {
  const red = await sharp({ create: { width: 1400, height: 900, channels: 3, background: '#c00' } }).jpeg().toBuffer();
  const blue = await sharp({ create: { width: 1400, height: 900, channels: 3, background: '#00c' } }).jpeg().toBuffer();
  const green = await sharp({ create: { width: 1400, height: 900, channels: 3, background: '#0c0' } }).jpeg().toBuffer();
  const out = await composeCover({ direction: 'collage', assets: [asset(red), asset(blue), asset(green, { kind: 'person' })], title: 't', seed: 1, sizes: ['main'] });
  const [W, H] = SIZES.main;
  const px = async (x) => { const { data } = await sharp(out.main).extract({ left: x, top: Math.round(H * 0.3), width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true }); return [...data]; };
  const center = await px(Math.round(W / 2));
  assert.ok(center[1] > center[0] && center[1] > center[2], `centro verde (pessoa): ${center}`);
  // No meio da transição, a cor é mistura (verde + vermelho), não um corte seco.
  const edge = await px(Math.round(W * 0.22 + W * 0.56 * 0.14));
  assert.ok(edge[0] > 40 && edge[1] > 40, `transição misturada: ${edge}`);
});
