// Montagem do Reel: cenas em tela cheia (1080x1920, 30 fps), corte a cada 1,5 a 3 s, legenda queimada e logo.
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import sharp from 'sharp';
import { duracao, ffmpeg } from './ffmpeg.mjs';
import { legendaAss } from './legenda.mjs';

const FPS = 30;
const CENA_MAX = 2.6;
const LOGO = fileURLToPath(new URL('./assets/logo.png', import.meta.url));
const FONTES = fileURLToPath(new URL('./assets/fontes', import.meta.url));
const X264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-r', String(FPS)];

/** Cortes no começo de cada fala; fala comprida vira duas ou mais cenas. Os tempos cobrem o vídeo inteiro, em quadros exatos. */
export function planoDeCortes(falas, total, max = CENA_MAX) {
  const marcos = [0, ...falas.slice(1).map((f) => f.ini), total];
  const cenas = [];
  for (let i = 0; i < marcos.length - 1; i++) {
    const partes = Math.max(1, Math.ceil((marcos[i + 1] - marcos[i]) / max));
    for (let k = 0; k < partes; k++) cenas.push(marcos[i] + ((marcos[i + 1] - marcos[i]) * k) / partes);
  }
  const q = [...cenas, total].map((t) => Math.round(t * FPS));
  return q.slice(0, -1).map((a, i) => ({ ini: a / FPS, dur: (q[i + 1] - a) / FPS })).filter((c) => c.dur > 0);
}

/** Que mídia entra em cada corte: trailer abre e domina; uma imagem a cada 4 cortes. Sem trailer, as imagens se revezam. */
export function escolheMidia(n, { video, imagens }) {
  let k = 0;
  const imagem = () => ({ tipo: 'imagem', i: k++ % imagens.length });
  return Array.from({ length: n }, (_, i) => (video && !(imagens.length && i % 4 === 3) ? { tipo: 'video' } : imagem()));
}

// Quadro escuro, liso ou de cartela (fundo chapado com letreiro) não serve de cena.
export async function quadroBom(jpg) {
  const s = await sharp(jpg).stats();
  const brilho = s.channels.slice(0, 3).reduce((a, c) => a + c.mean, 0) / 3;
  return s.entropy > 5.6 && brilho > 28 && brilho < 225;
}

// Inícios de cena espalhados pelo trailer, pulando o começo e o fim (logos e classificação indicativa).
async function trechos(video, cortes, dir) {
  const total = await duracao(video);
  const de = Math.min(6, total * 0.12);
  const ate = total * 0.86;
  const out = [];
  for (let i = 0; i < cortes.length; i++) {
    const alvo = de + ((ate - de - 3) * i) / Math.max(1, cortes.length);
    let bom = null;
    for (let d = 0; d < 6 && bom === null; d++) {
      const t = alvo + d * 0.7;
      const testes = await Promise.all([0.1, cortes[i].dur * 0.8].map(async (x, k) => {
        const f = join(dir, `t${k}.jpg`);
        await ffmpeg(['-ss', (t + x).toFixed(2), '-i', video, '-frames:v', '1', '-vf', 'scale=320:-2', f], 60_000);
        return quadroBom(f).catch(() => false);
      }));
      if (testes.every(Boolean)) bom = t;
    }
    out.push(bom);
  }
  return out;
}

const cenaVideo = (video, t, dur, arq) => ffmpeg(['-ss', t.toFixed(2), '-i', video, '-an',
  '-vf', `fps=${FPS},scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920,setsar=1,tpad=stop_mode=clone:stop_duration=3`,
  '-frames:v', String(Math.round(dur * FPS)), ...X264, '-crf', '16', arq]);

/** Cartela da assinatura ("Isso é PopCrash"): fundo escuro da marca com o logo grande. */
async function cartela(arq) {
  const logo = await sharp(LOGO).resize({ width: 900 }).toBuffer();
  await sharp({ create: { width: 1080, height: 1920, channels: 3, background: '#0e1322' } })
    .composite([{ input: logo, gravity: 'centre' }]).jpeg({ quality: 95 }).toFile(arq);
  return arq;
}

// Movimento de câmera na foto (desliza para um lado ou para o outro).
const cenaImagem = (jpg, dur, i, arq) => {
  const p = `t/${dur.toFixed(3)}`;
  const x = i % 2 ? `(iw-1080)*(1-${p})` : `(iw-1080)*${p}`;
  return ffmpeg(['-loop', '1', '-framerate', String(FPS), '-i', jpg,
    '-vf', `crop=1080:1920:x='${x}':y='(ih-1920)*${p}',setsar=1`, '-frames:v', String(Math.round(dur * FPS)), ...X264, '-crf', '16', arq]);
};

/** Monta o vídeo, só com a trilha em volume de fundo (a voz entra depois). A última fala é a assinatura, sobre a cartela do logo.
 * midia: { video?: { arq, credito }, imagens: [{ arq, credito }] }. Devolve os créditos que apareceram. */
export async function monta({ trilha, tempos, midia, dir, saida }) {
  const assinatura = tempos.falas.at(-1).ini - 0.5 / FPS; // os cortes caem em quadros exatos
  const todos = planoDeCortes(tempos.falas, tempos.total);
  const cortes = todos.filter((c) => c.ini < assinatura);
  const finais = todos.filter((c) => c.ini >= assinatura);
  const plano = escolheMidia(cortes.length, { video: midia.video, imagens: midia.imagens });
  const comVideo = plano.flatMap((p, i) => (p.tipo === 'video' ? [i] : []));
  const inicios = comVideo.length ? await trechos(midia.video.arq, comVideo.map((i) => cortes[i]), dir) : [];
  const creditos = [];
  const lista = [];
  let extra = 0;
  for (const [i, c] of cortes.entries()) {
    const arq = join(dir, `cena${i}.mp4`);
    const t = comVideo.includes(i) ? inicios[comVideo.indexOf(i)] : null;
    let credito;
    if (t !== null) {
      await cenaVideo(midia.video.arq, t, c.dur, arq);
      credito = midia.video.credito;
    } else {
      const im = midia.imagens[plano[i].tipo === 'imagem' ? plano[i].i : extra++ % Math.max(1, midia.imagens.length)];
      if (!im) throw new Error('trailer sem trecho aproveitável e sem imagem para o lugar');
      await cenaImagem(im.arq, c.dur, i, arq);
      credito = im.credito;
    }
    creditos.push({ texto: credito, ini: c.ini, fim: c.ini + c.dur });
    lista.push(`file '${arq}'`);
  }
  const fundo = await cartela(join(dir, 'cartela.jpg'));
  for (const [i, c] of finais.entries()) {
    const arq = join(dir, `final${i}.mp4`);
    await cenaImagem(fundo, c.dur, 0, arq);
    lista.push(`file '${arq}'`);
  }
  await writeFile(join(dir, 'cenas.txt'), lista.join('\n'));
  await writeFile(join(dir, 'legenda.ass'), legendaAss(tempos.falas, creditos));
  await ffmpeg(['-f', 'concat', '-safe', '0', '-i', join(dir, 'cenas.txt'), '-i', LOGO, '-i', trilha,
    '-filter_complex', `[1:v]scale=300:-1[l];[0:v][l]overlay=60:170:enable='lt(t,${assinatura.toFixed(3)})',ass=${join(dir, 'legenda.ass')}:fontsdir=${FONTES}[v];[2:a]loudnorm=I=-30:TP=-6:LRA=11[a]`,
    '-map', '[v]', '-map', '[a]', ...X264, '-crf', '20', '-maxrate', '8M', '-bufsize', '16M', '-g', '60',
    '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2', '-shortest', '-movflags', '+faststart', saida], 600_000);
  return [...new Set(creditos.map((c) => c.texto))];
}
