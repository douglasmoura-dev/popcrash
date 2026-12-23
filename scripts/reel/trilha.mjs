// Base musical baixa do Reel (batida leve e acordes graves em 100 bpm), sintetizada aqui: sem direito autoral de terceiros.
const SR = 24000;
const PASSO = 60 / 100;
const ACORDES = [[110, 164.8, 220], [87.3, 130.8, 174.6], [130.8, 196, 261.6], [98, 146.8, 196]];
const TAU = 2 * Math.PI;

function soma(m, t, dur, onda) {
  const a = Math.floor(t * SR);
  const n = Math.min(Math.floor(dur * SR), m.length - a);
  for (let i = 0; i < n; i++) m[a + i] += onda(i / SR);
}

export function amostras(total) {
  const m = new Float32Array(Math.round(total * SR));
  for (let i = 0; i * PASSO < total; i++) {
    soma(m, i * PASSO, 0.3, (k) => 0.5 * Math.sin(TAU * (45 * k + 1.6 * (1 - Math.exp(-k / 0.04)))) * Math.exp(-k / 0.09));
    for (const j of [0, 1]) {
      const f = ACORDES[Math.floor(i / 4) % 4][(i * 2 + j) % 3] * 2;
      soma(m, (i + j / 2) * PASSO, 0.35, (k) => 0.16 * Math.sin(TAU * f * k) * Math.exp(-k / 0.12) * Math.min(1, k / 0.004));
    }
  }
  const fim = Math.min(m.length, Math.floor(1.2 * SR));
  for (let i = 0; i < fim; i++) m[m.length - 1 - i] *= i / fim;
  return m;
}

/** WAV mono de 16 bits. */
export function trilhaWav(total) {
  const m = amostras(total);
  const b = Buffer.alloc(44 + m.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + m.length * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(m.length * 2, 40);
  m.forEach((x, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x)) * 32767), 44 + i * 2));
  return b;
}
