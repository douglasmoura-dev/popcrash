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

let available;
export async function upscaleOn() {
  if (process.env.UPSCALE === '0') return false;
  if (available === undefined) available = await access(BIN).then(() => true, () => false);
  return available;
}

const run = (args) => new Promise((resolve, reject) => {
  execFile(BIN, args, { timeout: 300_000, cwd: '/opt/realesrgan' }, (err, _out, stderr) =>
    (err ? reject(new Error(`realesrgan: ${(stderr || err.message).slice(-200)}`)) : resolve()));
});

// fetcher: fetch seguro (SSRF) de quem chama. Devolve JPEG com TARGET px de largura.
export async function upscale(url, width, fetcher) {
  if (width < MIN_SOURCE || width >= MIN_COVER_WIDTH) throw new Error(`largura ${width} fora da faixa`);
  const res = await fetcher(url);
  if (!res.ok) throw new Error(`imagem ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new Error('imagem grande demais');
  const dir = await mkdtemp(join(tmpdir(), 'upscale-'));
  try {
    const input = join(dir, 'in.png');
    const output = join(dir, 'out.png');
    await writeFile(input, await sharp(buf).png().toBuffer());
    // x4 (realesrgan-x4plus) e depois reduz para TARGET: melhor que ampliar 2x direto.
    await run(['-i', input, '-o', output, '-n', 'realesrgan-x4plus', '-s', '4']);
    const body = await sharp(await readFile(output)).resize({ width: TARGET, withoutEnlargement: true }).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
    return { body, type: 'image/jpeg' };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
