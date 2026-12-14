// Telas verdes (chroma key) em fotos "white label": acha cada tela, os 4 cantos e encaixa outra imagem nela.
// Só matemática sobre pixels RGBA, sem DOM: o editor (canvas) usa, e os testes rodam no node.

export type Pt = [number, number];
export type Quad = [Pt, Pt, Pt, Pt]; // sup-esq, sup-dir, inf-dir, inf-esq

// Quanto o pixel é "verde de tela": 0 = nada, 1 = tela pura. A mão por cima da tela fica 0 (oclusão de graça).
// `top` = verde mais forte da foto (keyTop): a rampa acompanha a foto, então um tom esverdeado na luz não vira tela.
export function keyAlpha(r: number, g: number, b: number, top = 140): number {
  const k = g - Math.max(r, b);
  const lo = Math.max(30, top * 0.4), hi = Math.max(lo + 20, top * 0.65);
  if (g < 90 || k <= lo) return 0;
  return Math.min(1, (k - lo) / (hi - lo));
}

// Verde de tela de referência: percentil 99 de (g - max(r, b)).
export function keyTop(rgba: Uint8ClampedArray): number {
  const n = rgba.length / 4;
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
    hist[g < 90 ? 0 : Math.max(0, g - Math.max(r, b))]++;
  }
  let acc = 0;
  for (let k = 255; k >= 0; k--) { acc += hist[k]; if (acc >= n * 0.01) return k; }
  return 0;
}

// Rótulos de componentes conectados (4-vizinhos) da máscara de tela.
function components(mask: Uint8Array, w: number, h: number, minArea: number): number[][] {
  const seen = new Uint8Array(w * h);
  const out: number[][] = [];
  const stack: number[] = [];
  for (let start = 0; start < w * h; start++) {
    if (!mask[start] || seen[start]) continue;
    const comp: number[] = [];
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      comp.push(i);
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j >= 0 && j < w * h && mask[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
      }
    }
    if (comp.length >= minArea) out.push(comp);
  }
  return out;
}

// Cantos pelo extremo em cada diagonal, no referencial girado `a` (guarda a perspectiva quando a tela está inteira).
function diagonalQuad(pts: Pt[], a: number): Quad {
  const c = Math.cos(-a), s = Math.sin(-a);
  const best = [[Infinity, 0], [-Infinity, 0], [-Infinity, 0], [Infinity, 0]] as [number, number][];
  pts.forEach(([x, y], i) => {
    const u = x * c - y * s, v = x * s + y * c;
    if (u + v < best[0][0]) best[0] = [u + v, i];
    if (u - v > best[1][0]) best[1] = [u - v, i];
    if (u + v > best[2][0]) best[2] = [u + v, i];
    if (u - v < best[3][0]) best[3] = [u - v, i];
  });
  return best.map(([, i]) => pts[i]) as Quad;
}

// Retângulo de menor área (ângulo de -45° a 45°): resiste a mão/braço tapando um canto.
function boxAt(pts: Pt[], a: number) {
  const c = Math.cos(-a), s = Math.sin(-a);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, y] of pts) {
    const u = x * c - y * s, v = x * s + y * c;
    if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
  }
  return { a, u0, u1, v0, v1, area: (u1 - u0) * (v1 - v0) };
}

function minBox(pts: Pt[]) {
  let best = boxAt(pts, 0);
  for (let d = -45; d < 45; d += 1) { const b = boxAt(pts, (d * Math.PI) / 180); if (b.area < best.area) best = b; }
  return best;
}

export const quadArea = (q: Quad) =>
  Math.abs(q.reduce((acc, p, i) => { const n = q[(i + 1) % 4]; return acc + p[0] * n[1] - n[0] * p[1]; }, 0)) / 2;

export function quadOf(pts: Pt[]): Quad {
  const b = minBox(pts);
  const diag = diagonalQuad(pts, b.a);
  if (quadArea(diag) >= b.area * 0.92) return diag; // tela inteira à vista
  const c = Math.cos(b.a), s = Math.sin(b.a);
  const back = (u: number, v: number): Pt => [u * c - v * s, u * s + v * c];
  return [back(b.u0, b.v0), back(b.u1, b.v0), back(b.u1, b.v1), back(b.u0, b.v1)];
}

// Limiar adaptativo: foto com verde espalhado (reflexo, tom da luz) não pode virar uma tela só.
function screenMask(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const top = keyTop(rgba);
  const raw = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) raw[i] = keyAlpha(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2], top) >= 0.5 ? 1 : 0;
  // Erosão de 1 px: quebra pontes finas entre telas vizinhas.
  const mask = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    mask[i] = raw[i] & raw[i - 1] & raw[i + 1] & raw[i - w] & raw[i + w];
  }
  return mask;
}

// Afasta os cantos do centro (compensa a erosão e a borda borrada).
function grow(q: Quad, by: number): Quad {
  const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
  return q.map(([x, y]) => [cx + (x - cx) * by, cy + (y - cy) * by]) as Quad;
}

// Acha as telas numa imagem RGBA (já reduzida). Devolve os cantos na escala `scale` (para voltar ao tamanho real).
export function findScreens(rgba: Uint8ClampedArray, w: number, h: number, scale = 1, max = 8): Quad[] {
  return components(screenMask(rgba, w, h), w, h, Math.max(40, w * h * 0.004))
    .sort((a, b) => b.length - a.length)
    .slice(0, max)
    .map((comp) => grow(quadOf(comp.map((i) => [(i % w) * scale, Math.floor(i / w) * scale] as Pt)), 1.04));
}

// Gira a ordem dos cantos (conteúdo de lado na tela): r = 0..3.
export const rotateQuad = (q: Quad, r: number): Quad => [0, 1, 2, 3].map((k) => q[(k + r) % 4]) as Quad;

// Ponto (u, v) em [0,1]² levado para dentro do quadrilátero (bilinear).
export function lerpQuad(q: Quad, u: number, v: number): Pt {
  const top: Pt = [q[0][0] + (q[1][0] - q[0][0]) * u, q[0][1] + (q[1][1] - q[0][1]) * u];
  const bot: Pt = [q[3][0] + (q[2][0] - q[3][0]) * u, q[3][1] + (q[2][1] - q[3][1]) * u];
  return [top[0] + (bot[0] - top[0]) * v, top[1] + (bot[1] - top[1]) * v];
}

// Afim que leva o triângulo (s0,s1,s2) da origem para (d0,d1,d2): [a,b,c,d,e,f] do setTransform.
export function affine(s: [Pt, Pt, Pt], d: [Pt, Pt, Pt]): [number, number, number, number, number, number] {
  const [[x0, y0], [x1, y1], [x2, y2]] = s;
  const [[u0, v0], [u1, v1], [u2, v2]] = d;
  const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0) || 1e-9;
  const a = ((u1 - u0) * (y2 - y0) - (u2 - u0) * (y1 - y0)) / det;
  const c = ((u2 - u0) * (x1 - x0) - (u1 - u0) * (x2 - x0)) / det;
  const b = ((v1 - v0) * (y2 - y0) - (v2 - v0) * (y1 - y0)) / det;
  const dd = ((v2 - v0) * (x1 - x0) - (v1 - v0) * (x2 - x0)) / det;
  return [a, b, c, dd, u0 - a * x0 - c * y0, v0 - b * x0 - dd * y0];
}

// Tamanho aproximado da tela (largura x altura) para encaixar a imagem sem distorcer.
export function quadSize(q: Quad): { w: number; h: number } {
  const d = (p: Pt, r: Pt) => Math.hypot(p[0] - r[0], p[1] - r[1]);
  return { w: (d(q[0], q[1]) + d(q[3], q[2])) / 2, h: (d(q[0], q[3]) + d(q[1], q[2])) / 2 };
}
