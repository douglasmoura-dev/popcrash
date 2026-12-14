// Telas verdes no navegador: acha as telas da foto e desenha logos/fotos dentro, com perspectiva e com a
// mão/objetos por cima continuando por cima (a máscara é o próprio verde). Tudo no canvas, sem IA.
import { affine, findScreens, keyAlpha, keyTop, lerpQuad, quadSize, rotateQuad, type Pt, type Quad } from '@/lib/chroma';
import type { Screen } from '@/lib/cover-editor';

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, no) => { const el = new Image(); el.onload = () => ok(el); el.onerror = no; el.src = src; });
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return { c, ctx: c.getContext('2d', { willReadFrequently: true })! };
}

export async function detectScreens(src: string): Promise<Screen[]> {
  const el = await load(src);
  const k = Math.min(1, 480 / Math.max(el.naturalWidth, el.naturalHeight));
  const { c, ctx } = canvas(el.naturalWidth * k, el.naturalHeight * k);
  ctx.drawImage(el, 0, 0, c.width, c.height);
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  return findScreens(data, c.width, c.height, 1 / k).map((q) => ({ q, rot: 0 }));
}

// Logo (PNG transparente): fundo branco e logo centralizado. Foto: cobre a tela toda.
function fitted(el: HTMLImageElement, w: number, h: number, logo: boolean) {
  const { c, ctx } = canvas(w, h);
  const iw = el.naturalWidth, ih = el.naturalHeight;
  if (logo) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    const k = Math.min((c.width * 0.72) / iw, (c.height * 0.6) / ih);
    ctx.drawImage(el, (c.width - iw * k) / 2, (c.height - ih * k) / 2, iw * k, ih * k);
  } else {
    const k = Math.max(c.width / iw, c.height / ih);
    ctx.drawImage(el, (c.width - iw * k) / 2, (c.height - ih * k) / 2, iw * k, ih * k);
  }
  return c;
}

// Desenha `img` dentro do quadrilátero: grade de triângulos, cada um com sua transformação afim.
function warp(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, q: Quad, n = 12) {
  const W = img.width, H = img.height;
  const tri = (s: [Pt, Pt, Pt], d: [Pt, Pt, Pt]) => {
    ctx.save();
    const cx = (d[0][0] + d[1][0] + d[2][0]) / 3, cy = (d[0][1] + d[1][1] + d[2][1]) / 3;
    ctx.beginPath();
    d.forEach(([x, y], i) => { const px = x + Math.sign(x - cx) * 0.7, py = y + Math.sign(y - cy) * 0.7; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
    ctx.closePath();
    ctx.clip();
    ctx.setTransform(...affine(s, d));
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  };
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const u0 = i / n, u1 = (i + 1) / n, v0 = j / n, v1 = (j + 1) / n;
    const s = (u: number, v: number): Pt => [u * W, v * H];
    const d = (u: number, v: number) => lerpQuad(q, u, v);
    tri([s(u0, v0), s(u1, v0), s(u1, v1)], [d(u0, v0), d(u1, v0), d(u1, v1)]);
    tri([s(u0, v0), s(u1, v1), s(u0, v1)], [d(u0, v0), d(u1, v1), d(u0, v1)]);
  }
}

const hasAlpha = (src: string) => src.startsWith('data:image/png');

// Foto final: original + conteúdo de cada tela, recortado pelo verde (o que estava por cima continua por cima).
export async function composeScreens(base: string, screens: Screen[]): Promise<string> {
  const el = await load(base);
  const { c, ctx } = canvas(el.naturalWidth, el.naturalHeight);
  ctx.drawImage(el, 0, 0);
  const filled = screens.filter((s) => s.fill);
  if (!filled.length) return base;
  const layer = canvas(c.width, c.height);
  for (const sc of filled) {
    const q = rotateQuad(sc.q as Quad, sc.rot);
    const { w, h } = quadSize(q);
    warp(layer.ctx, fitted(await load(sc.fill!.src), w, h, hasAlpha(sc.fill!.src)), q);
  }
  const bp = ctx.getImageData(0, 0, c.width, c.height);
  const lp = layer.ctx.getImageData(0, 0, c.width, c.height);
  const b = bp.data, l = lp.data;
  const top = keyTop(b);
  for (let i = 0; i < b.length; i += 4) {
    if (!l[i + 3]) continue;
    const a = keyAlpha(b[i], b[i + 1], b[i + 2], top) * (l[i + 3] / 255);
    if (!a) continue;
    // De propósito: muda só a cópia de saída (getImageData), para tirar o reflexo verde da borda da tela.
    b[i + 1] = Math.min(b[i + 1], Math.max(b[i], b[i + 2]));
    for (let k = 0; k < 3; k++) b[i + k] = b[i + k] * (1 - a) + l[i + k] * a;
  }
  ctx.putImageData(bp, 0, 0);
  return c.toDataURL('image/jpeg', 0.9);
}
