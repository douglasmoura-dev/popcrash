// Seleção automática das visualizações de dados (#198, #207). Roda na geração (fill-news), nunca por visita.
// O motor olha os blocos que a IA propôs e, quando a forma dos dados pede um gráfico mais informativo, propõe a
// versão promovida com os MESMOS números: a candidata passa pela mesma validação contra a fonte (a2ui.mjs) e o plano
// visual fica com a de mais valor, tirando a outra por redundância (visual-plan.mjs). Nada é inventado aqui.
//   Tabela itens x períodos (2-4 itens, 3+ períodos)       -> Linhas (multilinha)
//   Tabela 1-3 itens x 3+ critérios de nota, fonte com nota -> Radar
//   Tabela 3+ x 3+ números do mesmo tipo                    -> MapaCalor
//   Tabela 4+ itens x 2 medidas, fonte relaciona as duas    -> Dispersao
//   Tabela 2-8 itens x 2-5 partes que somam o total (coluna Total ou "dos quais") -> BarrasEmpilhadas
//   Numeros + Serie do mesmo número (último valor igual)    -> sparkline no cartão
//   Barras com faixas numéricas (0 a 10 h, 1 estrela...)    -> Histograma
//   Barras 3+ partes e total citado ("ao todo", "total")    -> Treemap
//   Barras de valores em moeda com total citado (custos)    -> CustoDetalhado
import { faixaNum } from './quant-charts.mjs';

const norm = (s = '') => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const toNum = (s) => {
  const m = String(s ?? '').match(/-?\d{1,3}(?:\.\d{3})+(?:,\d+)?|-?\d+(?:[.,]\d+)?/);
  return m ? Number(m[0].replace(/\.(?=\d{3}\b)/g, '').replace(',', '.')) : NaN;
};
const AUSENTE = /^(—|–|-|n\/?d|sem dado)$/i;
const cel = (x) => (AUSENTE.test(String(x).trim()) ? null : toNum(x));
const PERIODO = /^(\d{4}|(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\w*\.?( de \d{4})?|\d{1,2}º? ?(tri|trimestre|semestre|semana|fim de semana)|(q|t)\d( \d{4})?|(semana|episodio|ep\.?|temporada|mes|dia) ?\d+)$/;
const NOTA = /\bnota|pontua|avalia|criterio|atribut|review|critica|score\b/;
const RELACAO = /relac|correla|quanto mais|quanto menor|custo-beneficio|custo beneficio|por real|em funcao d|proporcional/;
const TOTAL = /(?:total|ao todo|no total|somad\w*|soma|no geral)\D{0,40}?((?:R\$|US\$|€)?\s?\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)|((?:R\$|US\$|€)?\s?\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)\s*(?:\p{L}+\s){0,3}(?:no total|ao todo|somad)/giu;
const MOEDA = /^(R\$|US\$|€|£)/;
// Partes de um preço ou custo (não de uma receita qualquer, como bilheteria por país: essa é Treemap).
const CUSTO = /imposto|taxa|tribut|margem|custo|frete|repasse|fica(m)? com|se divide|compos/;

// Tabela numérica: colunas 1..n com número (ou ausente) em todas as linhas.
function numerica(t) {
  const linhas = Array.isArray(t.linhas) ? t.linhas : [];
  const colunas = Array.isArray(t.colunas) ? t.colunas : [];
  if (linhas.length < 2 || colunas.length < 3) return null;
  const vals = linhas.map((l) => (Array.isArray(l) ? l.slice(1).map(cel) : []));
  const ok = vals.every((v) => v.length === colunas.length - 1 && v.every((x) => x === null || Number.isFinite(x)));
  return ok && vals.flat().some((x) => x !== null) ? { itens: linhas.map((l) => String(l[0])), cab: colunas.slice(1).map(String), vals } : null;
}

const serieDe = (n) => n.itens.map((nome, i) => ({ nome, valores: n.vals[i] }));
// Itens x períodos (2 a 4 itens, 3+ períodos): evolução.
const linhasDe = (t, n) => (n.cab.length >= 3 && n.itens.length >= 2 && n.itens.length <= 4
  ? [{ component: 'Linhas', titulo: t.titulo || '', unidade: t.unidade || '', rotulos: n.cab, series: serieDe(n) }] : []);
// 1 a 3 itens com notas completas em 3+ critérios, numa fonte que fala de nota/avaliação: perfil.
const radarDe = (t, n, fonte) => (NOTA.test(fonte) && n.cab.length >= 3 && n.itens.length <= 3 && n.vals.every((v) => v.every((x) => x !== null)) && Math.max(...n.vals.flat()) <= 100
  ? [{ component: 'Radar', titulo: t.titulo || '', eixos: n.cab, series: serieDe(n) }] : []);
// Grade 3x3 ou maior do mesmo número: mapa de calor.
const calorDe = (t, n) => (n.itens.length >= 3 && n.cab.length >= 3
  ? [{ component: 'MapaCalor', titulo: t.titulo || '', unidade: t.unidade || '', linhas: n.itens, colunas: n.cab, valores: n.vals }] : []);
// Partes de um todo por item: a última coluna "Total" é a soma das outras (sai do gráfico), ou a fonte diz que o
// número se divide ("dos quais", "divididos entre"). 2 a 5 partes, 2 a 8 itens, nenhuma célula vazia.
const PARTES = /\b(dos quais|das quais|divid\w*|repartid\w*|distribuid\w*|sendo \d)/;
const somaConfere = (v) => Math.abs(v.slice(0, -1).reduce((a, x) => a + x, 0) - v.at(-1)) <= Math.max(0.01, v.at(-1) * 0.005);
function empilhadasDe(t, n, fonte) {
  if (n.vals.some((v) => v.some((x) => x === null)) || n.itens.length < 2 || n.itens.length > 8) return [];
  const comTotal = /^total/.test(norm(n.cab.at(-1))) && n.vals.every(somaConfere);
  const partes = comTotal ? n.cab.slice(0, -1) : n.cab;
  if (partes.length < 2 || partes.length > 5 || (!comTotal && !PARTES.test(fonte))) return [];
  return [{ component: 'BarrasEmpilhadas', titulo: t.titulo || '', unidade: t.unidade || '', partes,
    itens: n.itens.map((rotulo, i) => ({ rotulo, valores: comTotal ? n.vals[i].slice(0, -1) : n.vals[i] })) }];
}
function deTabela(t, fonte) {
  const n = numerica(t);
  if (!n) return [];
  if (n.cab.every((c) => PERIODO.test(norm(c).trim()))) return linhasDe(t, n);
  const empilhadas = empilhadasDe(t, n, fonte);
  if (empilhadas.length) return empilhadas;
  const radar = radarDe(t, n, fonte);
  return radar.length ? radar : calorDe(t, n);
}
// Dispersão: Tabela com exatamente 2 medidas (a Tabela de 3 colunas não passa em numerica()).
function dispersaoDeTabela(t, fonte) {
  const colunas = Array.isArray(t.colunas) ? t.colunas : [];
  const linhas = Array.isArray(t.linhas) ? t.linhas : [];
  if (colunas.length !== 3 || linhas.length < 4 || !RELACAO.test(fonte)) return [];
  const pontos = linhas.map((l) => ({ rotulo: String(l?.[0] ?? ''), x: cel(l?.[1]), y: cel(l?.[2]) }));
  if (!pontos.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))) return [];
  return [{ component: 'Dispersao', titulo: t.titulo || '', x: { rotulo: String(colunas[1]) }, y: { rotulo: String(colunas[2]) }, pontos }];
}

// Total citado na fonte maior ou igual à soma das partes (o validador confere de novo).
function totalCitado(fonte, soma) {
  for (const m of String(fonte).matchAll(TOTAL)) {
    const v = toNum(m[1] ?? m[2]);
    if (Number.isFinite(v) && v >= soma * 0.995) return v;
  }
  return null;
}
function deBarras(b, fonte) {
  const itens = (Array.isArray(b.itens) ? b.itens : []).filter((i) => i && Number.isFinite(toNum(i.valor)));
  if (itens.length < 3) return [];
  if (itens.every((i) => faixaNum(i.rotulo))) {
    return [{ component: 'Histograma', titulo: b.titulo || '', unidade: b.unidade || '', faixas: itens.map((i) => ({ rotulo: i.rotulo, valor: toNum(i.valor) })) }];
  }
  const total = totalCitado(fonte, itens.reduce((n, i) => n + toNum(i.valor), 0));
  if (!total) return [];
  if (MOEDA.test(String(b.unidade || '').trim()) && CUSTO.test(norm(fonte))) {
    return [{ component: 'CustoDetalhado', titulo: b.titulo || '', moeda: String(b.unidade).trim().match(MOEDA)[1], total, itens: itens.map((i) => ({ rotulo: i.rotulo, valor: toNum(i.valor) })) }];
  }
  return [{ component: 'Treemap', titulo: b.titulo || '', unidade: b.unidade || '', total, itens: itens.map((i) => ({ rotulo: i.rotulo, valor: toNum(i.valor) })) }];
}

// Sparkline no cartão: o Numeros ganha a série do mesmo número quando há uma Serie cujo último ponto é o valor do
// cartão (60 milhões depois de 20, 40, 60). O validador confere de novo cada valor na fonte.
function numerosComSerie(b, blocos) {
  const series = blocos.filter((x) => x?.component === 'Serie' && Array.isArray(x.pontos))
    .map((x) => x.pontos.map((p) => toNum(p?.valor)).filter(Number.isFinite)).filter((v) => v.length >= 3);
  let mudou = false;
  const itens = (b.itens || []).map((i) => {
    const v = toNum(i?.valor);
    const s = Number.isFinite(v) && !i.serie && series.find((x) => Math.abs(x.at(-1) - v) < 1e-6);
    if (!s) return i;
    mudou = true;
    return { ...i, serie: s.slice(-12) };
  });
  return mudou ? { ...b, itens } : null;
}

/** Blocos da IA com a série posta nos cartões de número (o resto igual). */
export const cartoesComSerie = (blocos = [], outros = []) => blocos.map((b) => (b?.component === 'Numeros' ? numerosComSerie(b, [...blocos, ...outros]) || b : b));

/** Candidatas promovidas a partir dos blocos da IA (sem validação: quem chama passa por validBlocks). */
export function promocoes(blocos = [], source = '') {
  const fonte = norm(source);
  const tem = new Set(blocos.map((b) => b?.component));
  return blocos.flatMap((b) => {
    if (b?.component === 'Tabela') return [...deTabela(b, fonte), ...dispersaoDeTabela(b, fonte)];
    if (b?.component === 'Barras') return deBarras(b, source);
    return [];
  }).filter((c) => !tem.has(c.component));
}
