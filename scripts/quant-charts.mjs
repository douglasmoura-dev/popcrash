// Cálculos determinísticos das visualizações de dados (#198): escalas, mapa de calor, treemap, dispersão,
// cascata e histograma. Mesma regra do quant.mjs: a IA só aponta valores citados na fonte; o resto é conta do código.
// Usado na validação (a2ui.mjs) e no renderizador SSR (src/components/a2ui/Graficos.tsx). Sem dependência.

const round = (n, d = 1) => { const f = 10 ** d; const r = Math.round(n * f) / f; return Object.is(r, -0) ? 0 : r; };

/**
 * Escala "redonda" para eixos: de 0 (ou do mínimo negativo) até um teto múltiplo de 1, 2, 2,5 ou 5 × 10^k.
 * @param {number[]} valores @param {number} [alvo] quantas marcas (aprox.)
 * @returns {{ min: number, max: number, passo: number, marcas: number[] }}
 */
export function escala(valores, alvo = 4) {
  const nums = valores.filter((v) => typeof v === 'number' && Number.isFinite(v));
  const lo = Math.min(0, ...nums);
  const hi = Math.max(0, ...nums);
  if (hi === lo) return { min: lo, max: lo + 1, passo: 1, marcas: [lo, lo + 1] };
  const bruto = (hi - lo) / alvo;
  const mag = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= bruto);
  const min = Math.floor(lo / passo) * passo;
  const max = Math.ceil(hi / passo) * passo;
  const marcas = [];
  for (let v = min; v <= max + passo / 2; v += passo) marcas.push(round(v, 6));
  return { min, max, passo, marcas };
}

/** Escala de notas/atributos (Radar): a citada na fonte, se cobre os valores; senão 5, 10 ou 100 pelo maior valor. */
export function escalaRadar(valores, citada) {
  const max = Math.max(...valores);
  if (typeof citada === 'number' && citada > 0 && citada >= max) return { max: citada, inferida: false };
  const max2 = [5, 10, 100].find((e) => max <= e);
  return max2 ? { max: max2, inferida: true } : null;
}

/**
 * Mapa de calor: nível 0 a 4 de cada célula, linear entre o menor e o maior valor da matriz. null = sem dado.
 * O valor sempre aparece escrito na célula; o nível só reforça (nunca a cor sozinha).
 */
export function niveisCalor(valores) {
  const nums = valores.flat().filter((v) => typeof v === 'number');
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const nivel = (v) => (typeof v !== 'number' ? null : max === min ? 2 : Math.min(4, Math.floor(((v - min) / (max - min)) * 5)));
  return { min, max, niveis: valores.map((l) => l.map(nivel)) };
}

/**
 * Treemap "squarified" (Bruls et al.): retângulos com área proporcional ao valor, o mais quadrados possível.
 * Determinístico (ordem decrescente de valor, empate pela ordem original).
 * @param {{valor:number}[]} itens @returns {{ i: number, x: number, y: number, w: number, h: number }[]} i = índice original
 */
export function treemap(itens, largura = 100, altura = 60) {
  const total = itens.reduce((n, x) => n + x.valor, 0);
  if (!(total > 0)) return [];
  const area = largura * altura;
  const fila = itens.map((x, i) => ({ i, a: (x.valor / total) * area })).filter((x) => x.a > 0).sort((p, q) => q.a - p.a || p.i - q.i);
  const out = [];
  let r = { x: 0, y: 0, w: largura, h: altura };
  const pior = (linha, lado) => {
    const s = linha.reduce((n, x) => n + x.a, 0);
    const mx = Math.max(...linha.map((x) => x.a));
    const mn = Math.min(...linha.map((x) => x.a));
    return Math.max((lado * lado * mx) / (s * s), (s * s) / (lado * lado * mn));
  };
  const assenta = (linha) => {
    const s = linha.reduce((n, x) => n + x.a, 0);
    if (r.w >= r.h) {
      const w = s / r.h;
      let y = r.y;
      for (const x of linha) { const h = x.a / w; out.push({ i: x.i, x: r.x, y, w, h }); y += h; }
      r = { x: r.x + w, y: r.y, w: r.w - w, h: r.h };
    } else {
      const h = s / r.w;
      let x0 = r.x;
      for (const x of linha) { const w = x.a / h; out.push({ i: x.i, x: x0, y: r.y, w, h }); x0 += w; }
      r = { x: r.x, y: r.y + h, w: r.w, h: r.h - h };
    }
  };
  let linha = [];
  for (const x of fila) {
    const lado = Math.min(r.w, r.h);
    if (!linha.length || pior([...linha, x], lado) <= pior(linha, lado)) linha.push(x);
    else { assenta(linha); linha = [x]; }
  }
  if (linha.length) assenta(linha);
  return out.map((q) => ({ i: q.i, x: round(q.x, 2), y: round(q.y, 2), w: round(q.w, 2), h: round(q.h, 2) }));
}

/**
 * Correlação de Pearson entre x e y (5+ pontos). Texto neutro: diz a força e o sentido, nunca causa.
 * @returns {{ r: number, forca: 'forte'|'moderada'|'fraca', sentido: 'positiva'|'negativa' } | null}
 */
export function correlacao(xs, ys) {
  const n = xs.length;
  if (n < 5 || ys.length !== n) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  if (!sxx || !syy) return null;
  const r = round(sxy / Math.sqrt(sxx * syy), 2);
  const a = Math.abs(r);
  return { r, forca: a >= 0.7 ? 'forte' : a >= 0.4 ? 'moderada' : 'fraca', sentido: r >= 0 ? 'positiva' : 'negativa' };
}

/**
 * Cascata (waterfall): valor inicial + passos com sinal = valor final, calculado aqui.
 * Com o final citado na fonte, confere a conta (tolerância de 0,5% ou 0,05 em valores pequenos): sem bater, null.
 * @returns {{ barras: {de:number, ate:number}[], fim: number, confere: boolean } | null}
 */
export function cascata(inicio, passos, fimCitado) {
  if (![inicio, ...passos].every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
  let acc = inicio;
  const barras = passos.map((v) => { const de = acc; acc = round(acc + v, 6); return { de, ate: acc }; });
  const fim = round(acc, 6);
  if (typeof fimCitado === 'number') {
    const tol = Math.max(Math.abs(fimCitado) * 0.005, 0.05);
    if (Math.abs(fim - fimCitado) > tol) return null;
    return { barras, fim: fimCitado, confere: true };
  }
  return { barras, fim, confere: false };
}

// Faixa de histograma a partir do rótulo como a fonte escreve: "10 a 20 horas", "10-20", "até 10", "acima de 50",
// "mais de 50", "50+", "5 estrelas". Devolve {de, ate} (ate = Infinity para faixa aberta) ou null.
const N = '(\\d+(?:[.,]\\d+)?)';
const num = (s) => Number(String(s).replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
export function faixaNum(rotulo = '') {
  const t = String(rotulo).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  let m = t.match(new RegExp(`^(?:de |entre )?${N}\\s*(?:a|ate|-|–|e)\\s*${N}\\b`));
  if (m) return num(m[1]) <= num(m[2]) ? { de: num(m[1]), ate: num(m[2]) } : null;
  m = t.match(new RegExp(`^(?:ate|menos de|abaixo de|<)\\s*${N}\\b`));
  if (m) return { de: -Infinity, ate: num(m[1]) };
  m = t.match(new RegExp(`^(?:acima de|mais de|a partir de|>)\\s*${N}\\b|^${N}\\s*(?:\\+|ou mais)`));
  if (m) return { de: num(m[1] ?? m[2]), ate: Infinity };
  m = t.match(new RegExp(`^${N}(?:\\s+\\p{L}+)?$`, 'u'));
  if (m) return { de: num(m[1]), ate: num(m[1]) };
  return null;
}

/**
 * Histograma: faixas ordenadas e sem sobreposição (a ordem é decidida aqui, não pela IA). Calcula total, faixa mais
 * comum (moda) e a faixa da mediana. Faixas que se sobrepõem = dados de recortes diferentes: null.
 * @param {{rotulo:string, valor:number}[]} faixas @param {boolean} percentual valores em % de um mesmo total
 */
export function histograma(faixas, percentual = false) {
  const comLimite = faixas.map((f) => ({ ...f, lim: faixaNum(f.rotulo) }));
  if (comLimite.some((f) => !f.lim)) return null;
  const ord = [...comLimite].sort((a, b) => a.lim.de - b.lim.de || a.lim.ate - b.lim.ate);
  for (let i = 1; i < ord.length; i++) {
    const a = ord[i - 1].lim, b = ord[i].lim;
    // Bordas iguais ("0 a 10", "10 a 20") são a convenção comum; sobreposição maior não.
    if (b.de < a.ate || (a.de === a.ate && b.de === b.ate && a.de === b.de)) return null;
  }
  const total = round(ord.reduce((n, f) => n + f.valor, 0), 2);
  if (percentual && total > 100.5) return null;
  const moda = ord.reduce((m, f, i) => (f.valor > ord[m].valor ? i : m), 0);
  let acc = 0;
  const mediana = ord.findIndex((f) => (acc += f.valor) >= total / 2);
  return { faixas: ord.map(({ lim, ...f }) => f), total, moda, mediana };
}
