// Fallback visual determinístico (#137): quando o modelo não propõe a comparação, o motor procura na fonte
// frases do tipo "X passou de A para B" e monta um bloco Variacao. Nada é inventado: a candidata passa pelo
// mesmo validador dos blocos da IA (valores na fonte e no texto da matéria, mesma unidade), e o cálculo é do código.
import { tecnicoCandidates } from './a2ui-tecnico.mjs';
import { semInvisiveis } from './texto.mjs';

import { chaveamentoCandidates } from './grafos.mjs';
import { promocoes, cartoesComSerie } from './chart-plan.mjs';
import { uiFirstCandidates, mesclaPremiacao, rankingComAssunto, premiacaoCandidates } from './ui-first.mjs';

const NUM = /\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?/.source;
const CUR = /(?:R\$|US\$|\$|€|£)/.source;
const UNIT = /%|mil(?:h(?:ão|ões|oes))?|bilh(?:ão|ões|oes)|trilh(?:ão|ões|oes)|fps|ms|segundos?|minutos?|horas?|dias?|GB|TB|MB|GHz|MHz|W|tokens?(?:\/s)?|pontos|anos?/.source;
// Unidade só como palavra inteira e da lista conhecida ("20 alunos" não tem unidade; "milhares" não é "mil").
const VAL = `(${CUR})?\\s?(${NUM})(?:\\s?(${UNIT})(?![\\p{L}\\p{N}]))?`;
const VERB = /(?:passou|passaram|subiu|subiram|caiu|caíram|cresceu|cresceram|aumentou|aumentaram|diminuiu|diminuíram|saltou|saltaram|foi|foram|recuou|recuaram|baixou|baixaram|reduziu|reduziram|evoluiu|evoluíram)/.source;
const SUBJ = /([\p{L}\p{N}][\p{L}\p{N} ]{2,60}?)/u.source;
const WHEN1 = /(?:\s+(?:em|no|na)\s+(\d{4}|[\p{L}\p{N} ]{2,20}?))?/u.source;
const WHEN2 = /(?:\s+(?:em|no|na)\s+(\d{4}))?/.source;
// "<assunto> <verbo> de <valor> (em 2024) para <valor> (em 2025)"
// O assunto começa no início de uma palavra (nunca no meio de "título").
const RE = new RegExp(`(?<![\\p{L}\\p{N}])${SUBJ}\\s+${VERB}\\s+(?:de\\s+)?${VAL}${WHEN1}\\s+(?:para|a)\\s+${VAL}${WHEN2}`, 'giu');

const toNum = (s) => Number(String(s).replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
const STOP = new Set(['a', 'o', 'as', 'os', 'de', 'do', 'da', 'dos', 'das', 'que', 'e', 'em', 'no', 'na', 'com', 'por', 'um', 'uma', 'seu', 'sua']);
// Assunto: as últimas palavras antes do verbo, sem artigos soltos nas pontas.
function metricaOf(raw, max = 4) {
  const w = raw.trim().split(/\s+/).filter(Boolean).slice(-max);
  while (w.length && STOP.has(w[0].toLowerCase())) w.shift();
  return w.join(' ');
}
const unidadeOf = (cur, unit) => [cur, unit].filter(Boolean).join(' ').trim();

// Os dois lados na mesma unidade e moeda ("800 mil para 1,2 milhão" não é comparável direto).
const mesmaUnidade = (a, b) => !a || !b || a === b;
const ANO = /^\d{4}$/;

// Uma ocorrência de "de A para B" vira candidata, ou null.
function candidata(m) {
  const [, assunto, c1, n1, u1, quando1, c2, n2, u2, quando2] = m;
  if (!mesmaUnidade(u1, u2) || !mesmaUnidade(c1, c2)) return null;
  const metrica = metricaOf(assunto);
  if (metrica.length < 3) return null;
  const anos = ANO.test(quando1 || '') && ANO.test(quando2 || '');
  const unidade = unidadeOf(c1 || c2, u1 || u2);
  return {
    component: 'Variacao',
    titulo: metrica.charAt(0).toUpperCase() + metrica.slice(1),
    antes: anos ? quando1 : 'Antes',
    depois: anos ? quando2 : 'Depois',
    itens: [{ metrica, antes: toNum(n1), depois: toNum(n2), ...(unidade ? { unidade } : {}) }],
  };
}

/** Candidatas a Variacao tiradas da fonte (sem validação; quem chama passa por validBlocks). */
export function variacaoCandidates(source = '') {
  const text = semInvisiveis(source).replace(/\s+/g, ' ');
  return [...text.matchAll(RE)].map(candidata).filter(Boolean).slice(0, 3);
}

// #139: "4,7 milhões no episódio 1, 5,7 milhões no episódio 2 e 8,2 milhões no episódio 4" vira Serie (3+ pontos
// na mesma frase, mesma unidade). Os rótulos são os períodos como a fonte escreve; o validador confere cada ponto.
const PONTO = new RegExp(`${VAL}\\s+(?:no|na|nos|nas|em)\\s+([\\p{L}\\p{N}º ]{2,30}?)(?=\\s*(?:,|;|\\.|\\s+e\\s+|$))`, 'gu');
// Rótulo de período (tempo): sem isso a "série" seria de regiões ou critérios ("na China", "em arte"), que não é tempo.
const PERIODO_ROT = /^((\d{1,2}º|primeir|segund|terceir|quart|quint|ultim)\w* )?(fim de semana|semana|mes|ano|dia|trimestre|semestre|temporada|episodio|ep\.?|rodada|mes \d+|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|segunda|terca|quarta|quinta|sexta|sabado|domingo)\b|^(19|20)\d{2}$|^(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\b/;
const ehPeriodo = (r) => PERIODO_ROT.test(r.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim());
// #265: o título da série sai do último trecho antes do 1º ponto (depois de vírgula/dois-pontos). Se esse trecho já tem
// um valor com o nome da coisa contada ("foram 300 mil assinaturas no ano de estreia, 17 milhões em 2022..."),
// o nome ("assinaturas") é a métrica; antes saía "Mil assinaturas no ano de estreia,".
const CONTADO = new RegExp(`${VAL}\\s+(\\p{L}{4,})`, 'u');
function metricaDaSerie(antes) {
  const trecho = antes.split(/[,:;]/).map((t) => t.trim()).filter((t) => /\p{L}/u.test(t)).at(-1) || '';
  const contado = trecho.match(CONTADO);
  if (contado && !STOP.has(contado[4].toLowerCase())) return contado[4].toLowerCase();
  let t = trecho;
  for (let k = 0; k < 3; k++) t = t.replace(/\s+(foi|foram|fez|teve|somou|registrou|de|da|do)\s*$/i, '').replace(/^(foi|foram)\s+/i, '');
  return metricaOf(t, 6);
}
function serieDaFrase(frase) {
  const pts = [...frase.matchAll(PONTO)];
  if (pts.length < 3 || !pts.every((m) => ehPeriodo(m[4]))) return null;
  const unidade = unidadeOf(pts[0][1], pts[0][3]);
  if (!pts.every((m) => unidadeOf(m[1], m[3]) === unidade)) return null;
  const metrica = metricaDaSerie(frase.slice(0, pts[0].index));
  const anual = pts.every((m) => /^(19|20)\d{2}$/.test(m[4].trim()));
  const titulo = metrica ? `${metrica.charAt(0).toUpperCase()}${metrica.slice(1)}${anual && !/\bano\b/i.test(metrica) ? ' por ano' : ''}` : '';
  return {
    component: 'Serie',
    titulo,
    unidade,
    pontos: pts.map((m) => ({ rotulo: m[4].trim(), valor: toNum(m[2]) })),
  };
}
export function serieCandidates(source = '') {
  const frases = String(source).replace(/\s+/g, ' ').replace(/(\d)\.(\d)/g, '$1\u0000$2').split(/(?<=[.!?])\s+/).map((f) => f.replace(/\u0000/g, '.'));
  return frases.map(serieDaFrase).filter(Boolean).slice(0, 1);
}

// #141: "US$ 3 por milhão de tokens" vira Simulador de custo (preço citado x quantidade que o leitor escolhe).
const POR = /(R\$|US\$|€|£)\s?(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)\s+(?:por|a cada|\/)\s+(milhão de tokens|mil tokens|milhão de tokens de entrada|milhão de tokens de saída|mês|hora|GB|TB|ano|usuário|kWh)(?![\p{L}])/giu;
// UI First (Douglas, 15/12, referência "simulador de autonomia"): "perde até 18% da autonomia a 38 °C" + "700 km de
// autonomia" vira Simulador: o leitor ajusta o valor de partida e vê o resultado com o percentual citado. Só com o
// percentual e um valor de partida com unidade na mesma frase do assunto; o padrão é esse valor (premissa ajustável).
const PCT = /\b(perde|perdem|perder|perda de|reduz|reduzem|redução de|queda de|cai|caem|corte de|desconto de|economia de|aumento de|alta de|sobe|sobem|reajuste de)\s+(?:de\s+)?(?:até\s+|cerca de\s+|em\s+|quase\s+)?(\d+(?:,\d+)?)\s?%\s+(?:d[aoe]s?|n[ao]s?|em)\s+([\p{L}-]{4,})/giu;
const GANHO = /^(aumento|alta|sobe|sobem|reajuste)/i;
const BASE = /(R\$|US\$)\s?(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?|(\d{1,3}(?:\.\d{3})+|\d+)\s?(km|kWh|mAh|GB|TB|horas|fps|W)\b/u;
// Texto limitado e frases cortadas em 400 caracteres: as regex rodam só sobre trechos curtos (ReDoS).
const frasesDe = (t) => String(t).slice(0, 60_000).replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).map((f) => f.slice(0, 400));
export function percentualCandidates(source = '') {
  const frases = frasesDe(source);
  const achados = frases.flatMap((f) => [...f.matchAll(PCT)].map((m) => ({ f, verbo: m[1], pct: toNum(m[2]), assunto: m[3].toLowerCase() })))
    .filter((a) => a.pct > 0 && a.pct < 100);
  for (const a of achados.sort((x, y) => y.pct - x.pct)) {
    const base = frases.filter((f) => f.toLowerCase().includes(a.assunto)).map((f) => f.match(BASE)).find(Boolean);
    if (!base) continue;
    const unidade = base[1] || base[4];
    const valor = toNum((base[2] || base[3]).replace(/\./g, ''));
    if (!(valor > 0)) continue;
    const ganho = GANHO.test(a.verbo);
    const nome = a.assunto[0].toUpperCase() + a.assunto.slice(1);
    const condicao = a.f.match(/\b(?:a|em|com)\s+(\d+(?:,\d+)?\s?°C)/u)?.[1];
    const passo = valor >= 1000 ? 10 : 1;
    return [{
      component: 'Simulador',
      titulo: `Simule ${ganho ? 'o aumento' : 'a perda'} de ${a.assunto}`,
      constantes: [{ id: 'pct', rotulo: `${ganho ? 'aumento' : 'perda'} de ${a.assunto}`, valor: a.pct, unidade: '%' }],
      entradas: [{ id: 'base', rotulo: `${nome} de partida`, unidade, padrao: valor, min: 0, max: Math.ceil((valor * 2) / passo) * passo, passo }],
      formula: ganho ? 'base + base * pct / 100' : 'base - base * pct / 100',
      resultado: { rotulo: `${nome} ${ganho ? 'com o aumento' : 'com a perda'}`, unidade },
      premissas: [`Simulação ilustrativa com ${ganho ? 'o aumento' : 'a perda'} de ${String(a.pct).replace('.', ',')}% ${ganho ? 'citado' : 'citada'} na matéria${condicao ? ` (${condicao})` : ''}.`],
      grafico: 'base',
    }];
  }
  return [];
}

export function simuladorCandidates(source = '') {
  const m = [...String(source).replace(/\s+/g, ' ').matchAll(POR)][0];
  if (!m) return percentualCandidates(source);
  const [, cur, num, por] = m;
  const unidade = por.toLowerCase();
  const plural = { 'mês': 'meses', 'hora': 'horas', 'ano': 'anos', 'usuário': 'usuários', 'milhão de tokens': 'milhões de tokens', 'mil tokens': 'milhares de tokens' };
  return [{
    component: 'Simulador',
    titulo: 'Simule o custo',
    constantes: [{ id: 'preco', rotulo: `preço por ${unidade}`, valor: toNum(num), unidade: cur }],
    entradas: [{ id: 'quantidade', rotulo: `Quantidade (${plural[unidade] || unidade})`, padrao: 1, min: 0, max: 100000, passo: 1 }],
    formula: 'quantidade * preco',
    resultado: { rotulo: 'Custo estimado', unidade: cur },
    premissas: ['Conta direta com o preço citado, sem impostos, descontos ou franquias.'],
  }];
}

// Medidor (Douglas, 15/12): nota de agregador citada no texto ("No Metacritic, o jogo estreou com 99 pontos e está
// em 98"). A nota atual é a que vem depois de "está/segue/caiu para/subiu para ... em"; sem ela, a da estreia ou a única.
// O validador confere a escala do agregador e a frase.
const AGREGADOR = /\b(Metacritic|Metascore|OpenCritic|IMDb|Rotten Tomatoes|Letterboxd|MyAnimeList|AniList)\b/i;
const NOTA_N = '(\\d{1,3}(?:[.,]\\d)?)';
const ATUAL = new RegExp(`\\b(?:est[aá]|segue|aparece|ficou|caiu|subiu|recuou)\\s+(?:\\p{L}+\\s+){0,2}?(?:em|com|para|a)\\s+${NOTA_N}`, 'iu');
const ESTREIA = new RegExp(`\\b(?:estre\\p{L}*|lan[cç]\\p{L}*|chegou)\\s+(?:\\p{L}+\\s+){0,2}?com\\s+${NOTA_N}`, 'iu');
const NOTA_UNICA = new RegExp(`${NOTA_N}\\s*(?:pontos|de nota|/\\s*(?:5|10|100)|%)`, 'iu');
const NOME_AGREGADOR = { metacritic: 'Metacritic', metascore: 'Metacritic', opencritic: 'OpenCritic', imdb: 'IMDb', 'rotten tomatoes': 'Rotten Tomatoes', letterboxd: 'Letterboxd', myanimelist: 'MyAnimeList', anilist: 'AniList' };
export function medidorCandidates(text = '') {
  const itens = [];
  for (const f of frasesDe(text)) {
    const ag = f.match(AGREGADOR);
    if (!ag) continue;
    const atual = f.match(ATUAL)?.[1];
    const estreia = f.match(ESTREIA)?.[1];
    const nota = atual ?? estreia ?? f.match(NOTA_UNICA)?.[1];
    const fonte = NOME_AGREGADOR[ag[1].toLowerCase()];
    if (!nota || itens.some((i) => i.fonte === fonte)) continue;
    itens.push({ fonte, nota: toNum(nota), ...(atual && estreia ? { estreia: toNum(estreia) } : {}) });
  }
  if (!itens.length) return [];
  return [{ component: 'Medidor', titulo: itens.length === 1 ? `Nota no ${itens[0].fonte}` : 'Notas da crítica', itens: itens.slice(0, 3) }];
}

// Medidor da IA e do texto viram um só (15/12, post 308: a IA mandou "Metacritic 98" e o texto tinha "estreou com 99";
// o da IA ficava e a estreia se perdia). Mesmo agregador e mesma nota: completa a estreia; agregador novo entra junto.
const mesmaFonte = (a, b) => String(a?.fonte || '').toLowerCase() === String(b?.fonte || '').toLowerCase();
export function mesclaMedidor(blocos = []) {
  const meds = blocos.filter((b) => b?.component === 'Medidor');
  if (meds.length < 2) return blocos;
  const itens = [];
  for (const it of meds.flatMap((m) => (Array.isArray(m.itens) ? m.itens : []))) {
    const igual = itens.find((x) => mesmaFonte(x, it) && toNum(x.nota) === toNum(it.nota));
    if (igual) { if (igual.estreia === undefined && it.estreia !== undefined) igual.estreia = it.estreia; continue; }
    if (!itens.some((x) => mesmaFonte(x, it))) itens.push({ ...it });
  }
  const junto = { ...meds[0], itens: itens.slice(0, 3) };
  return blocos.flatMap((b) => (b === meds[0] ? [junto] : meds.includes(b) ? [] : [b]));
}

/**
 * Fallbacks determinísticos do motor (assinatura comum): blocos candidatos a partir do texto, sem IA.
 * Quem chama valida (validBlocks com a fonte) e planeja (planBlocks); aqui só se propõe.
 * @param {{ source?: string, html?: string, title?: string, niche?: string }} input
 */
// #204: confrontos com vencedor por fase viram Chaveamento sem depender da IA (scripts/grafos.mjs).
export function fromText({ source = '', html = '' } = {}) {
  const text = source || String(html).replace(/<[^>]+>/g, ' ');
  // UI First (14/12): prêmios e tempo até um marco, lidos do texto da matéria (ou da fonte sem matéria).
  const materia = html ? String(html).replace(/<[^>]+>/g, ' ') : text;
  // Prêmios também lidos da fonte: ela pode dar o nome oficial da categoria que a matéria encurtou (mesclaPremiacao junta).
  const daFonte = source && html ? premiacaoCandidates(source) : [];
  return [...variacaoCandidates(text), ...serieCandidates(text), ...simuladorCandidates(text), ...medidorCandidates(text), ...chaveamentoCandidates(text), ...tecnicoCandidates(text), ...uiFirstCandidates(materia), ...daFonte];
}

// Blocos da IA + fallbacks do motor. A IA vem primeiro: se o bloco dela passar na validação, o plano fica com ele
// (um de cada componente); se ela não mandou ou mandou inválido, o do motor ocupa o lugar.
// #198: depois da IA, as promoções de gráfico (mesmos números em forma mais informativa, chart-plan.mjs).
export function comFallback(blocos, ctx = {}) {
  // UI First (14/12): prêmios da IA e do motor viram uma premiação só; o assunto entra no ranking que persegue.
  const materia = ctx.html ? String(ctx.html).replace(/<[^>]+>/g, ' ') : ctx.source || '';
  const doTexto = fromText(ctx);
  // Sparkline (15/12): cartão de número da IA ganha a série do mesmo número (Serie da IA ou do texto).
  const ia = cartoesComSerie(blocos, doTexto);
  return rankingComAssunto(mesclaMedidor(mesclaPremiacao([...ia, ...promocoes(ia, ctx.source || ''), ...doTexto])), materia);
}
