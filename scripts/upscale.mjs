// Último recurso para capa: quando nenhuma fonte tem imagem grande, amplia a melhor imagem pequena com o
// Real-ESRGAN (código aberto, roda no próprio VPS via ncnn + Vulkan em CPU, sem API paga).
// O binário vem no Dockerfile (target worker) em /opt/realesrgan; sem ele, a ampliação fica desligada.
import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { MIN_COVER_WIDTH } from './image-size.mjs';

const BIN = process.env.REALESRGAN_BIN || '/opt/realesrgan/realesrgan-ncnn-vulkan';
const MIN_SOURCE = 400; // abaixo disso nem a ampliação salva
const MAX_BYTES = 15 * 1024 * 1024;
const TARGET = 1600;
// Só modelos que vêm no zip do Real-ESRGAN; qualquer outro valor cai no padrão.
const MODELS = new Set(['realesr-animevideov3', 'realesrgan-x4plus', 'realesrgan-x4plus-anime']);
export const MODEL = MODELS.has(process.env.REALESRGAN_MODEL) ? process.env.REALESRGAN_MODEL : 'realesr-animevideov3';

let available;
export async function upscaleOn() {
  if (process.env.UPSCALE === '0') return false;
  if (available === undefined) available = await access(BIN).then(() => true, () => false);
  return available;
}

const run = (args) => new Promise((resolve, reject) => {
  execFile(BIN, args, { timeout: 240_000, cwd: '/opt/realesrgan' }, (err, _out, stderr) =>
    (err ? reject(new Error(`realesrgan: ${(stderr || err.message).slice(-200)}`)) : resolve()));
});

// fetcher: fetch seguro (SSRF) de quem chama. Devolve JPEG com TARGET px de largura.
export async function upscale(url, width, fetcher) {
  if (width < MIN_SOURCE || width >= MIN_COVER_WIDTH) throw new Error(`largura ${width} fora da faixa`);
  const res = await fetcher(url);
  if (!res.ok) throw new Error(`imagem ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  return { body: await upscaleBytes(buf, width), type: 'image/jpeg' };
}

// Mesma ampliação a partir dos bytes já baixados (agente visual). Devolve JPEG com TARGET px de largura.
export async function upscaleBytes(buf, width) {
  if (width < MIN_SOURCE || width >= MIN_COVER_WIDTH) throw new Error(`largura ${width} fora da faixa`);
  if (buf.length > MAX_BYTES) throw new Error('imagem grande demais');
  const dir = await mkdtemp(join(tmpdir(), 'upscale-'));
  try {
    const input = join(dir, 'in.png');
    const output = join(dir, 'out.png');
    await writeFile(input, await sharp(buf).png().toBuffer());
    // realesr-animevideov3: modelo leve (o realesrgan-x4plus leva vários minutos na CPU do VPS).
    // Escala mínima que passa de MIN_COVER_WIDTH; depois reduz para TARGET.
    const scale = String(Math.min(4, Math.max(2, Math.ceil(MIN_COVER_WIDTH / width))));
    await run(['-i', input, '-o', output, '-n', MODEL, '-s', scale]);
    return await sharp(await readFile(output)).resize({ width: TARGET, withoutEnlargement: true }).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
