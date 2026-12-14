// Conteúdo técnico e simulações (#203). Contrato: docs/a2ui-composicao.md, seção 13.
// Só cálculos determinísticos e constantes de padrão público: o que a IA manda vira dado, nunca código. Nenhum comando ou
// trecho de código é executado (Codigo e Terminal são texto); contas só aqui ou em formula.mjs. Roda na geração e no
// SSR; o cliente repete as mesmas contas com a escolha do leitor (sem IA por visita, sem rede).

// ---------- Codigo: diff linha a linha (CodeDiff), calculado pelo código ----------
export const MAX_LINHAS_CODIGO = 40;

/** Diff de linhas por LCS: [{ tipo: 'igual'|'add'|'del', texto }]. Entradas limitadas a MAX_LINHAS_CODIGO linhas. */
export function diffLinhas(antes = [], depois = []) {
  const a = antes.slice(0, MAX_LINHAS_CODIGO);
  const b = depois.slice(0, MAX_LINHAS_CODIGO);
  const L = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { out.push({ tipo: 'igual', texto: a[i] }); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out.push({ tipo: 'del', texto: a[i++] });
    else out.push({ tipo: 'add', texto: b[j++] });
  }
  while (i < a.length) out.push({ tipo: 'del', texto: a[i++] });
  while (j < b.length) out.push({ tipo: 'add', texto: b[j++] });
  return out;
}

// ---------- Telas: densidade de pixels (PixelDensitySimulator) e prévia em escala (DevicePreview) ----------
const r1 = (n) => Math.round(n * 10) / 10;
const mdc = (a, b) => (b ? mdc(b, a % b) : a);

/** Proporção "19,5:9" (lado longo : 9) ou exata quando pequena ("16:9", "4:3"). */
const PROPORCOES = new Set(['16:9', '4:3', '16:10', '3:2', '21:9', '1:1', '5:4', '64:27', '32:9']);
export function proporcaoTela(longo, curto) {
  const g = mdc(longo, curto);
  const exata = `${longo / g}:${curto / g}`;
  return PROPORCOES.has(exata) ? exata : `${String(r1((longo / curto) * 9)).replace('.', ',')}:9`;
}

/** Medidas da tela a partir de diagonal (polegadas) e resolução: PPI, proporção, largura/altura físicas em cm. */
export function medidasTela({ polegadas, largura, altura }) {
  const longo = Math.max(largura, altura);
  const curto = Math.min(largura, altura);
  const diagPx = Math.hypot(longo, curto);
  const ppi = diagPx / polegadas;
  return {
    ppi: Math.round(ppi),
    proporcao: proporcaoTela(longo, curto),
    longoCm: r1((longo / ppi) * 2.54),
    curtoCm: r1((curto / ppi) * 2.54),
    megapixels: r1((longo * curto) / 1e6),
  };
}

// Referência de acuidade (padrão público): visão 20/20 separa cerca de 60 pixels por grau de visão.
export const PPD_REFERENCIA = 60;
/** Pixels por grau de visão a uma distância (cm): ppi × distância(pol) × tan(1°). */
export const pixelsPorGrau = (ppi, distanciaCm) => Math.round(ppi * (distanciaCm / 2.54) * Math.tan(Math.PI / 180));
/** Distância (cm) a partir da qual os pixels deixam de ser distinguíveis (60 ppd). */
export const distanciaRetina = (ppi) => Math.round((PPD_REFERENCIA / (ppi * Math.tan(Math.PI / 180))) * 2.54);

// ---------- Gamut: espaços de cor (ColorGamutExplorer) ----------
// Primárias CIE 1931 xy dos padrões (constantes públicas, não vêm da IA nem da fonte).
export const ESPACOS = {
  sRGB: { nome: 'sRGB', primarias: [[0.64, 0.33], [0.3, 0.6], [0.15, 0.06]] },
  'DCI-P3': { nome: 'DCI-P3', primarias: [[0.68, 0.32], [0.265, 0.69], [0.15, 0.06]] },
  'Adobe RGB': { nome: 'Adobe RGB', primarias: [[0.64, 0.33], [0.21, 0.71], [0.15, 0.06]] },
  'Rec. 2020': { nome: 'Rec. 2020', primarias: [[0.708, 0.292], [0.17, 0.797], [0.131, 0.046]] },
};
const ALIAS_ESPACO = [
  [/^s ?rgb$/, 'sRGB'], [/^(dci[- ]?p3|display ?p3|p3)$/, 'DCI-P3'], [/^adobe ?rgb$/, 'Adobe RGB'],
  [/^(rec\.? ?2020|bt\.? ?2020|itu[- ]r bt\.? ?2020)$/, 'Rec. 2020'],
];
export const espacoDe = (s) => ALIAS_ESPACO.find(([re]) => re.test(String(s ?? '').trim().toLowerCase()))?.[1] || '';
// Contorno do locus espectral CIE 1931 (2°), 380 a 700 nm: desenho de referência do diagrama.
export const LOCUS = [
  [0.1741, 0.005], [0.144, 0.0297], [0.1241, 0.0578], [0.1096, 0.0868], [0.0913, 0.1327], [0.0687, 0.2007], [0.0454, 0.295],
  [0.0235, 0.4127], [0.0082, 0.5384], [0.0039, 0.6548], [0.0139, 0.7502], [0.0389, 0.812], [0.0743, 0.8338], [0.1142, 0.8262],
  [0.1547, 0.8059], [0.2296, 0.7543], [0.3016, 0.6923], [0.3731, 0.6245], [0.4441, 0.5547], [0.5125, 0.4866], [0.5752, 0.4242],
  [0.627, 0.3725], [0.6915, 0.3083], [0.719, 0.2809], [0.7347, 0.2653],
];
const area = (p) => Math.abs(p.reduce((s, [x, y], i) => { const [x2, y2] = p[(i + 1) % p.length]; return s + (x * y2 - x2 * y); }, 0)) / 2;
/** Área do triângulo do espaço em relação ao sRGB no diagrama xy (calculada aqui; ex.: Rec. 2020 ≈ 1,9×). */
export const areaRelativa = (espaco) => (ESPACOS[espaco] ? Math.round((area(ESPACOS[espaco].primarias) / area(ESPACOS.sRGB.primarias)) * 100) / 100 : null);

// ---------- Memoria: uso de memória (MemoryVisualizer) ----------
/** Partes + livre (total − soma, calculado aqui). null se a soma passar do total. */
export function usoMemoria(total, partes) {
  const soma = partes.reduce((s, p) => s + p.valor, 0);
  if (!(total > 0) || soma > total * 1.0001) return null;
  const pct = (v) => Math.round((v / total) * 1000) / 10;
  const livre = Math.round((total - soma) * 100) / 100;
  return { partes: partes.map((p) => ({ ...p, pct: pct(p.valor) })), livre, livrePct: pct(livre) };
}

// ---------- Tokens: divisão ilustrativa (TokenVisualizer) ----------
// Sem tokenizador real do modelo no site: a divisão citada na fonte vale como "real"; senão, a do código é rotulada
// como ilustração (palavras e pontuação), nunca como contagem do modelo.
export function tokensIlustrativos(texto) {
  return String(texto).match(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu)?.slice(0, 80) || [];
}

// ---------- Fallbacks do motor (sem IA): blocos candidatos a partir do texto da fonte ----------
const NUM = '(\\d{1,2}(?:[.,]\\d{1,2})?)';
const TELA = new RegExp(`${NUM}\\s*(?:polegadas|pol\\.?|")[^.]{0,80}?(\\d{3,4})\\s*[x×]\\s*(\\d{3,4})`, 'giu');
const TELA_INV = new RegExp(`(\\d{3,4})\\s*[x×]\\s*(\\d{3,4})[^.]{0,80}?${NUM}\\s*(?:polegadas|pol\\.?|")`, 'giu');
// Nome de aparelho antes do verbo ("O iPhone 17 Pro tem tela..."): palavras com maiúscula (ou iPhone, eGPU) e números.
const PAL = '(?:\\p{Lu}|\\p{Ll}\\p{Lu})[\\p{L}\\d+-]*';
const VERBOS = ['tem', 'traz', 'terá', 'tera', 'conta com', 'usa', 'vem com', 'possui', 'ganha', 'adota', 'aposta em', 'cobre', 'alcança', 'atinge', 'reproduz'];
const ANTES = new RegExp(['((?:', PAL, ')(?:\\s+(?:', PAL, '|\\d+\\p{L}*|mini)){0,4})\\s+(?:', VERBOS.join('|'), ')\\b[^.]*$'].join(''), 'u');
const ARTIGO = /^(?:O|A|Os|As|Um|Uma|Esse|Essa|Este|Esta|Novo|Nova|Já|Ja|E)\s+/u;
const nomeAntes = (trecho) => (trecho.match(ANTES)?.[1] || '').replace(ARTIGO, '').trim();
const toNum = (s) => Number(String(s).replace(',', '.'));
// Fonte vem de páginas de terceiros: corta o tamanho antes das regex (todas com quantificadores limitados) e só roda
// cada uma se a palavra-chave aparece, para o custo ficar linear e pequeno mesmo com texto montado para travar.
const MAX_FONTE = 30000;
const textoFonte = (source) => String(source ?? '').slice(0, MAX_FONTE).replace(/\s+/g, ' ');

/** Telas citadas com diagonal e resolução na mesma frase (até 4). Nome: o aparelho antes do verbo, ou a diagonal. */
export function telasCandidates(source = '') {
  const text = textoFonte(source);
  if (!/polegada|pol\.?|"/iu.test(text) || !/\d{3,4}\s*[x×]\s*\d{3,4}/u.test(text)) return [];
  const itens = [];
  const add = (m, pol, w, h) => {
    const antes = text.slice(Math.max(0, m.index - 120), m.index);
    const frase = antes.slice(antes.lastIndexOf('. ') + 1);
    const nome = nomeAntes(frase);
    const item = { nome: nome || `${pol} polegadas`, polegadas: toNum(pol), largura: Number(w), altura: Number(h) };
    if (!itens.some((i) => i.nome === item.nome || (i.polegadas === item.polegadas && i.largura === item.largura))) itens.push(item);
  };
  for (const m of text.matchAll(TELA)) add(m, m[1], m[2], m[3]);
  for (const m of text.matchAll(TELA_INV)) add(m, m[3], m[1], m[2]);
  return itens.length ? [{ component: 'Telas', titulo: itens.length > 1 ? 'Telas lado a lado' : 'A tela em números', itens: itens.slice(0, 4) }] : [];
}

const GAMUT = /(\d{2,3}(?:[.,]\d)?)\s*%\s*(?:d[oa]s?\s+)?(?:espaço de cores\s+|gama\s+|padrão\s+)?(sRGB|DCI[- ]?P3|Display P3|Adobe RGB|Rec\.?\s?2020|BT\.?\s?2020)/giu;
/** Cobertura de espaço de cor citada ("100% do DCI-P3"). Produto: o que vem antes do verbo, se houver. */
export function gamutCandidates(source = '') {
  const text = textoFonte(source);
  if (!/%/.test(text) || !/sRGB|P3|Adobe RGB|2020/iu.test(text)) return [];
  const itens = [];
  for (const m of text.matchAll(GAMUT)) {
    const espaco = espacoDe(m[2]);
    const antes = text.slice(Math.max(0, m.index - 120), m.index);
    const produto = nomeAntes(antes.slice(antes.lastIndexOf('. ') + 1));
    if (espaco && !itens.some((i) => i.espaco === espaco && i.produto === produto)) itens.push({ ...(produto ? { produto } : {}), espaco, cobertura: toNum(m[1]) });
  }
  return itens.length ? [{ component: 'Gamut', titulo: 'Cores que a tela alcança', itens: itens.slice(0, 6) }] : [];
}

export const tecnicoCandidates = (source = '') => [...telasCandidates(source), ...gamutCandidates(source)];
