import { test } from 'node:test';
import assert from 'node:assert/strict';
import { affine, findScreens, keyAlpha, lerpQuad, rotateQuad, type Quad } from './chroma.ts';

// Imagem cinza com um retângulo verde girado `deg` graus, centro (cx,cy), lados w x h.
function scene(W: number, H: number, rects: { cx: number; cy: number; w: number; h: number; deg: number }[]) {
  const px = new Uint8ClampedArray(W * H * 4).fill(200);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    for (const r of rects) {
      const a = (-r.deg * Math.PI) / 180;
      const u = (x - r.cx) * Math.cos(a) - (y - r.cy) * Math.sin(a);
      const v = (x - r.cx) * Math.sin(a) + (y - r.cy) * Math.cos(a);
      if (Math.abs(u) <= r.w / 2 && Math.abs(v) <= r.h / 2) px.set([140, 250, 40, 255], (y * W + x) * 4);
    }
  }
  return px;
}

test('keyAlpha: verde de tela sim, pele e cinza não', () => {
  assert.equal(keyAlpha(140, 250, 40), 1);
  assert.equal(keyAlpha(200, 200, 200), 0);
  assert.equal(keyAlpha(220, 170, 140), 0);
});

test('findScreens: acha duas telas, a maior primeiro, com cantos certos', () => {
  const px = scene(200, 120, [{ cx: 60, cy: 60, w: 80, h: 50, deg: 30 }, { cx: 160, cy: 40, w: 30, h: 40, deg: 0 }]);
  const qs = findScreens(px, 200, 120);
  assert.equal(qs.length, 2);
  const [big, small] = qs;
  // tela reta: cantos nos extremos
  const near = (p: number[], q: number[]) => assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < 3, `${p} ~ ${q}`);
  near(small[0], [145, 20]);
  near(small[2], [175, 60]);
  // tela girada 30°: sup-esq e sup-dir na borda longa de cima (≈ 80 px de distância)
  const d = Math.hypot(big[1][0] - big[0][0], big[1][1] - big[0][1]);
  assert.ok(Math.abs(d - 80) < 8, `lado ${d}`);
});

test('rotateQuad e lerpQuad', () => {
  const q: Quad = [[0, 0], [10, 0], [10, 5], [0, 5]];
  assert.deepEqual(lerpQuad(q, 0.5, 0.5), [5, 2.5]);
  assert.deepEqual(rotateQuad(q, 1)[0], [10, 0]);
});

test('affine leva triângulo no triângulo', () => {
  const [a, b, c, d, e, f] = affine([[0, 0], [1, 0], [0, 1]], [[10, 10], [30, 10], [10, 50]]);
  const map = (x: number, y: number) => [a * x + c * y + e, b * x + d * y + f];
  assert.deepEqual(map(1, 0), [30, 10]);
  assert.deepEqual(map(0, 1), [10, 50]);
});

test('tela tapada num canto vira retângulo inteiro', async () => {
  const { quadArea } = await import('./chroma.ts');
  const px = scene(200, 120, [{ cx: 100, cy: 60, w: 120, h: 70, deg: 20 }]);
  for (let y = 0; y < 60; y++) for (let x = 0; x < 80; x++) px.set([200, 180, 160, 255], (y * 200 + x) * 4); // braço
  const [q] = findScreens(px, 200, 120);
  assert.ok(quadArea(q) > 120 * 70 * 0.85, `área ${quadArea(q)}`);
});
