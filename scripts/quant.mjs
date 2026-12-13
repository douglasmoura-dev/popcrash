// Cálculos quantitativos determinísticos dos blocos (issue #137, Quantitative Visual Intelligence).
// A IA só aponta valores que estão na fonte; diferença, percentual e proporção são calculados aqui.
// Nada é inventado: sem base válida (zero, negativa, unidade diferente), não há percentual.

const norm = (s = '') => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

// Unidades de tempo (menor é mais rápido) e de vazão (maior é mais rápido).
const TEMPO = /^(ms|milissegundos?|s|seg|segundos?|min|minutos?|h|horas?|dias?|semanas?|meses|anos?)$/;
const VAZAO = /(fps|tokens?\/s|it\/s|quadros por segundo|\/s$|por segundo|gb\/s|mb\/s|tflops|tops)/;
const PERCENT = /^(%|por ?cento|pontos? percentua(l|is)|p\.?p\.?)$/;

export function tipoUnidade(unidade = '') {
  const u = norm(unidade);
  if (PERCENT.test(u)) return 'percentual';
  if (TEMPO.test(u)) return 'tempo';
  if (VAZAO.test(u)) return 'vazao';
  return 'valor';
}

// Arredonda para exibir: 1 casa decimal, sem "-0".
const round1 = (n) => {
  const r = Math.round(n * 10) / 10;
  return Object.is(r, -0) ? 0 : r;
};
export const fmt = (n) => round1(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/**
 * Variação entre dois valores comprovados da mesma métrica e unidade.
 * - percentual (%): diferença em pontos percentuais (12% -> 15% = +3 p.p.), nunca "+25%".
 * - tempo: tempo menor = mais rápido; mostra a redução e quantas vezes mais rápido.
 * - demais: variação relativa (novo - antigo) / antigo × 100.
 * Base zero ou negativa: só a diferença absoluta (percentual não existe).
 * @returns {{ tipo: string, diferenca: number, percentual?: number, vezes?: number, sentido: 'alta'|'queda'|'estavel' } | null}
 */
export function variacao(antes, depois, unidade = '') {
  if (![antes, depois].every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const diferenca = round1(depois - antes);
  const sentido = diferenca > 0 ? 'alta' : diferenca < 0 ? 'queda' : 'estavel';
  const tipo = tipoUnidade(unidade);
  if (tipo === 'percentual') {
    if ([antes, depois].some((n) => n < 0 || n > 100)) return null;
    return { tipo: 'pontos', diferenca, sentido };
  }
  if (antes <= 0) return { tipo: 'absoluta', diferenca, sentido };
  const percentual = round1(((depois - antes) / antes) * 100);
  const out = { tipo: 'relativa', diferenca, percentual, sentido };
  if (tipo === 'tempo' && depois > 0 && depois < antes) return { ...out, tipo: 'tempo', vezes: round1(antes / depois) };
  if (tipo === 'vazao' && antes > 0 && depois > antes) return { ...out, tipo: 'vazao', vezes: round1(depois / antes) };
  return out;
}

// Texto da variação, neutro: diz o que mudou, sem dizer se é bom ou ruim (a direção sozinha não diz isso).
export function textoVariacao(v, unidade = '') {
  if (!v) return '';
  const sinal = (n) => (n > 0 ? `+${fmt(n)}` : fmt(n));
  const u = unidade && tipoUnidade(unidade) !== 'percentual' ? ` ${unidade}` : '';
  if (v.sentido === 'estavel') return 'Sem variação';
  if (v.tipo === 'pontos') return `${sinal(v.diferenca)} ponto${Math.abs(v.diferenca) === 1 ? '' : 's'} percentua${Math.abs(v.diferenca) === 1 ? 'l' : 'is'}`;
  if (v.tipo === 'absoluta') return `${sinal(v.diferenca)}${u} (sem base para percentual)`;
  if (v.tipo === 'tempo') return `${fmt(-v.percentual)}% menos tempo (${fmt(v.vezes)}× mais rápido)`;
  if (v.tipo === 'vazao') return `${sinal(v.percentual)}% (${fmt(v.vezes)}×)`;
  return `${sinal(v.percentual)}%`;
}

/**
 * Proporções (0 a 100%) com denominador comum.
 * 1 item: proporção simples (anel). 2+ itens: distribuição; soma acima de 100% = denominadores diferentes (rejeita);
 * soma abaixo de 100% ganha o resto como "Não detalhado", marcado como calculado.
 * @returns {{ itens: {rotulo:string, valor:number, calculado?:boolean}[] } | null}
 */
export const RESTO = 'Não detalhado';
export function proporcoes(itens) {
  if (!Array.isArray(itens) || !itens.length) return null;
  // Parte com 0% não é parte da distribuição.
  if (itens.some((i) => !(typeof i.valor === 'number' && Number.isFinite(i.valor) && i.valor > 0 && i.valor <= 100))) return null;
  if (itens.length === 1) return { itens };
  const soma = round1(itens.reduce((n, i) => n + i.valor, 0));
  if (soma > 100.5) return null;
  if (soma >= 99.5) return { itens };
  return { itens: [...itens, { rotulo: RESTO, valor: round1(100 - soma), calculado: true }] };
}

/**
 * Tendência de uma série no tempo (#139, HistoricalMetric): variação do primeiro ao último ponto com valor,
 * direção (alta, queda, estável ou oscila), pico e vale (índices) e quantas lacunas (pontos sem dado).
 * @param {(number|null)[]} valores na ordem do tempo; null = lacuna
 */
export function tendencia(valores, unidade = '') {
  const pts = valores.map((v, i) => ({ v, i })).filter((p) => typeof p.v === 'number' && Number.isFinite(p.v));
  if (pts.length < 2) return null;
  const passos = pts.slice(1).map((p, k) => p.v - pts[k].v);
  const direcao = passos.every((d) => d === 0) ? 'estavel' : passos.every((d) => d >= 0) ? 'alta' : passos.every((d) => d <= 0) ? 'queda' : 'oscila';
  const pico = pts.reduce((m, p) => (p.v > m.v ? p : m)).i;
  const vale = pts.reduce((m, p) => (p.v < m.v ? p : m)).i;
  return { direcao, variacao: variacao(pts[0].v, pts.at(-1).v, unidade), pico, vale, lacunas: valores.length - pts.length };
}

// #140 (SmartComparison): quantidades com unidade conversível, para comparar células de tabela.
const UNIDADES = {
  kb: ['bytes', 1 / 1024], mb: ['bytes', 1], gb: ['bytes', 1024], tb: ['bytes', 1024 * 1024],
  mhz: ['freq', 1], ghz: ['freq', 1000],
  ms: ['tempo', 0.001], s: ['tempo', 1], seg: ['tempo', 1], min: ['tempo', 60], h: ['tempo', 3600], horas: ['tempo', 3600], hora: ['tempo', 3600],
  w: ['potencia', 1], kw: ['potencia', 1000],
};
const QTD = /^(R\$|US\$|€|£)?\s?(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)\s?([\p{L}%/]+(?:\/s)?)?$/u;
const toNumBr = (s) => Number(String(s).replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
/** "16 GB" -> { valor: 16, dim: 'bytes', base: 16384 }; texto que não é só quantidade -> null. */
export function quantidade(texto = '') {
  const m = String(texto).trim().match(QTD);
  if (!m) return null;
  const valor = toNumBr(m[2]);
  if (!Number.isFinite(valor)) return null;
  const u = (m[3] || '').toLowerCase();
  const conv = Object.hasOwn(UNIDADES, u) ? UNIDADES[u] : null;
  const dim = m[1] ? `moeda:${m[1]}` : conv ? conv[0] : `u:${u}`;
  return { valor, dim, base: conv ? valor * conv[1] : valor };
}

export const AUSENTE = /^(—|–|-|n\/?d|n\/?a|nao informado|não informado|sem dado|\?)$/i;

/**
 * Análise de uma tabela (linhas = itens, colunas = atributos; coluna 0 = nome):
 * iguais[col] (todas as linhas com o mesmo valor: some no filtro "só diferenças"), extremos por coluna numérica
 * (maior/menor, sem dizer qual é melhor) e, com baseline (índice da linha de referência), a variação de cada célula.
 */
export function analiseTabela(linhas, baseline = -1) {
  const cols = linhas[0]?.length ?? 0;
  const iguais = [];
  const extremos = {};
  const deltas = {};
  for (let j = 1; j < cols; j++) {
    const vals = linhas.map((l) => l[j]);
    iguais[j] = vals.every((v) => v === vals[0]);
    const qs = vals.map((v) => (AUSENTE.test(v) ? null : quantidade(v)));
    const presentes = qs.filter(Boolean);
    const numerica = presentes.length >= 2 && qs.every((q, i) => q || AUSENTE.test(vals[i])) && presentes.every((q) => q.dim === presentes[0].dim);
    if (!numerica || iguais[j]) continue;
    const idx = qs.map((q, i) => (q ? i : -1)).filter((i) => i >= 0);
    extremos[j] = {
      max: idx.reduce((a, i) => (qs[i].base > qs[a].base ? i : a)),
      min: idx.reduce((a, i) => (qs[i].base < qs[a].base ? i : a)),
    };
    const ref = qs[baseline];
    const unidade = ref?.dim === 'u:%' ? '%' : ref?.dim === 'tempo' ? 's' : '';
    if (ref) deltas[j] = qs.map((q, i) => (q && i !== baseline ? variacao(ref.base, q.base, unidade) : null));
  }
  return { iguais, extremos, deltas };
}

/**
 * Níveis de um diagrama (#142): cada nó no nível = maior distância desde uma raiz (sem entrada). Com ciclo, os nós
 * que sobram ficam no último nível e "ciclo" vira true (a lista continua legível; nada é inventado).
 * @param {string[]} ids @param {{de:string,para:string}[]} conexoes
 */
export function niveis(ids, conexoes) {
  const entrada = new Map(ids.map((id) => [id, 0]));
  for (const c of conexoes) entrada.set(c.para, entrada.get(c.para) + 1);
  const nivel = new Map();
  let fila = ids.filter((id) => entrada.get(id) === 0);
  fila.forEach((id) => nivel.set(id, 0));
  while (fila.length) {
    const prox = [];
    for (const id of fila) for (const c of conexoes.filter((x) => x.de === id)) {
      nivel.set(c.para, Math.max(nivel.get(c.para) ?? 0, nivel.get(id) + 1));
      entrada.set(c.para, entrada.get(c.para) - 1);
      if (entrada.get(c.para) === 0) prox.push(c.para);
    }
    fila = prox;
  }
  const ciclo = ids.some((id) => entrada.get(id) > 0);
  const ultimo = Math.max(0, ...nivel.values()) + (ciclo ? 1 : 0);
  return { nivel: Object.fromEntries(ids.map((id) => [id, entrada.get(id) > 0 ? ultimo : nivel.get(id)])), ciclo };
}

// #143 (ScoreBreakdown): nota na escala da fonte. "9/10" -> 9 de 10; "4/5" -> 4 de 5; "93%" ou "93" -> de 100;
// "8,5" -> de 10. pct = posição na escala (0 a 100), só para desenhar a barra; o texto mostra a nota como a fonte.
export function escalaNota(nota = '') {
  const t = String(nota).trim().replace(',', '.');
  const m = t.match(/^(\d+(?:\.\d+)?)\s*(?:\/\s*(\d+(?:\.\d+)?)|(%))?$/);
  if (!m) return null;
  const valor = Number(m[1]);
  const escala = m[2] ? Number(m[2]) : m[3] || valor > 10 ? 100 : 10;
  if (!(escala > 0) || valor > escala) return null;
  return { valor, escala, pct: Math.round((valor / escala) * 1000) / 10 };
}

/** Média ponderada só com pesos explícitos (todos > 0); sem peso para alguma dimensão, null (não se inventa peso). */
export function mediaPonderada(itens) {
  if (!itens.length || itens.some((i) => !(i.peso > 0) || !Number.isFinite(i.pct))) return null;
  const soma = itens.reduce((n, i) => n + i.peso, 0);
  return Math.round((itens.reduce((n, i) => n + i.pct * i.peso, 0) / soma) * 10) / 10;
}
