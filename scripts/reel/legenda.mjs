// Legenda queimada no vídeo (ASS/libass): um trecho de até duas linhas por vez. A voz entra depois (Muse), na janela de
// cada frase; por isso a palavra falada não é destacada: sairia do tempo.
const LETRAS = 38; // duas linhas na tela
const hora = (s) => {
  const c = Math.max(0, Math.round(s * 100));
  const p = (n) => String(n).padStart(2, '0');
  return `${Math.floor(c / 360000)}:${p(Math.floor(c / 6000) % 60)}:${p(Math.floor(c / 100) % 60)}.${p(c % 100)}`;
};
const seguro = (t) => String(t).replace(/[{}\\\r\n]/g, '');

// Divide a fala entre as palavras pelo tamanho de cada uma (a voz entra depois).
export function tempoDasPalavras({ texto, ini, fim }) {
  const ws = texto.split(/\s+/).filter(Boolean);
  const peso = ws.map((w) => w.length + 2 + (/[.,!?:]$/.test(w) ? 2 : 0));
  const total = peso.reduce((a, b) => a + b, 0) || 1;
  let t = ini;
  return ws.map((w, i) => {
    const d = ((fim - ini) * peso[i]) / total;
    const out = { w, ini: t, fim: t + d };
    t += d;
    return out;
  });
}

export function grupos(ws, max = 8, letras = LETRAS) {
  const out = [];
  let g = [];
  for (const w of ws) {
    if (g.length && (g.length >= max || g.map((x) => x.w).join(' ').length + w.w.length + 1 > letras)) { out.push(g); g = []; }
    g.push(w);
    if (/[.!?]$/.test(w.w)) { out.push(g); g = []; }
  }
  if (g.length) out.push(g);
  return out;
}

/** falas: [{ texto, ini, fim }]; creditos: [{ texto, ini, fim }] (mostrados pequenos, no alto). */
export function legendaAss(falas, creditos = []) {
  const linhas = [];
  for (const f of falas) {
    // Divide a frase em partes parecidas, para não sobrar uma palavra sozinha no fim.
    const partes = Math.ceil(f.texto.length / LETRAS);
    for (const g of grupos(tempoDasPalavras(f), 8, Math.min(LETRAS, Math.ceil(f.texto.length / partes) + 6))) {
      linhas.push(`Dialogue: 1,${hora(g[0].ini)},${hora(g.at(-1).fim)},Fala,,0,0,0,,${g.map((x) => seguro(x.w)).join(' ')}`);
    }
  }
  for (const c of creditos) linhas.push(`Dialogue: 0,${hora(c.ini)},${hora(c.fim)},Credito,,0,0,0,,${seguro(c.texto)}`);
  return `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Fala,Barlow Condensed ExtraBold,104,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,8,3,2,90,90,560,1
Style: Credito,Inter,28,&H30FFFFFF,&H00FFFFFF,&H60000000,&H00000000,0,0,0,0,100,100,0,0,1,2,0,7,64,64,268,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${linhas.join('\n')}
`;
}
