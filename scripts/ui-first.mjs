// UI First (Douglas, 14/12: "tem que ser desenhável para quem tá lendo"): fallbacks do motor para o que a IA
// deixou em parágrafo. Só propõe candidatos a partir do texto; quem valida contra a fonte é o validador do bloco
// (scripts/a2ui.mjs), o mesmo das propostas da IA. Nada é inventado: nomes, categorias e números saem do texto.
//   - Premiacao: "X levou ... com oito estatuetas, incluindo A, B e C" + "a única categoria que não venceu foi D,
//     que ficou com Y" viram categorias com vencedor (troféus do X e a perdida).
//   - Barras: o mesmo marco medido em dias/meses/anos para 2+ títulos ("GTA 6 ... em 21 dias", "GTA 5 precisou de
//     869 dias") vira um gráfico de barras.

import { tempoPorExtenso } from './evidence.mjs';

// Frases longas demais (texto colado sem pontuação) são cortadas: as regex rodam sobre trechos curtos (ReDoS).
const MAX_FRASE = 600;
const frases = (t) => String(t).slice(0, 60_000).replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú"“])/u).map((f) => f.slice(0, MAX_FRASE));
const limpa = (s = '') => s.replace(/^[\s,;:]+|[\s,;:.]+$/g, '').trim();

// Sujeito: o nome logo antes do verbo, depois da última vírgula ("Na quinta-feira (11), GTA 6 levou" -> "GTA 6").
function sujeitoAntes(trecho) {
  const t = limpa(trecho.split(/[,;]|:(?!\s+[A-ZÀ-Ú])/u).pop() || '');
  const m = t.match(/((?:[A-ZÀ-Ú0-9][\p{L}\p{N}'’:-]*\s?){1,5})$/u);
  return m ? limpa(m[1]) : '';
}
// "A, B, C e D" -> [A, B, C, D]. O "e" só separa quando a próxima começa como as outras ("Melhor ..."), para não
// partir "Ação e Aventura".
function itensDaLista(s) {
  const partes = limpa(s).split(/,\s*/);
  const inicio = partes[0]?.split(' ')[0];
  const ultima = partes.pop() || '';
  const fim = inicio ? ultima.split(new RegExp(`\\s+e\\s+(?=${inicio.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b)`)) : [ultima];
  return [...partes, ...fim].map(limpa).filter((x) => x.length >= 3 && x.length <= 60 && /^[A-ZÀ-Ú]/u.test(x));
}

const LEVOU = /\b(levou|venceu|ganhou|conquistou|faturou|arrematou)\b/;
const LISTA = /(?:estatuetas|pr[eê]mios|trof[eé]us|categorias)[^.]*?\b(?:incluindo|entre elas|entre eles|como)\s+([^.]+)/i;
const PERDEU = /(?:única|unica|só|so)\s+categoria\s+(?:que|em que)\s+(?:não|nao)\s+(?:venceu|levou|ganhou)\s+foi\s+([^,]+?),\s*que\s+ficou\s+com\s+([^.]+)/i;
const EVENTO = /\b(?:no|na|do|da)\s+((?:The\s+)?(?:[A-Z][\p{L}]+\s){0,4}(?:Awards|Prêmio|Premio|Oscar|Globo de Ouro|Emmy|Grammy)(?:\s+\d{4})?)/u;

const EXT = { duas: 2, dois: 2, 'três': 3, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13 };
export function totalDePremios(f = '') {
  const m = String(f).match(/\b(\d{1,2}|duas|dois|três|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze)\s+(?:estatuetas|pr[eê]mios|trof[eé]us|categorias)\b/iu);
  return m ? (EXT[m[1].toLowerCase()] ?? Number(m[1])) : 0;
}
export function premiacaoCandidates(text = '') {
  for (const f of frases(text)) {
    const v = f.match(LEVOU);
    const lista = f.match(LISTA);
    if (!v || !lista) continue;
    const vencedor = sujeitoAntes(f.slice(0, v.index));
    if (!vencedor) continue;
    const principal = f.slice(v.index).match(/pr[eê]mio de ([^,]+?)(?=\s+(?:no|na)\s+[A-ZÀ-Ú]|,|$)/u)?.[1];
    const nomes = [...(principal ? [limpa(principal)] : []), ...itensDaLista(lista[1])];
    const categorias = nomes.filter((n, i, a) => a.indexOf(n) === i).map((categoria) => ({ categoria, indicados: [], vencedor }));
    const perdeu = text.match(PERDEU);
    if (perdeu) categorias.push({ categoria: limpa(perdeu[1]), indicados: [], vencedor: limpa(perdeu[2]) });
    if (categorias.length < 2) continue;
    const evento = f.match(EVENTO)?.[1]?.trim();
    // "com oito estatuetas": total de vitórias, para o placar dizer "5 das 8" quando o texto não lista todas.
    const total = totalDePremios(f);
    return [{ component: 'Premiacao', titulo: evento ? `Os prêmios no ${evento}` : 'Prêmios por categoria', ...(evento ? { evento } : {}), ...(total ? { total } : {}), categorias: categorias.slice(0, 8) }];
  }
  return [];
}

// Tempo até um marco: "<Título> ... em 21 dias", "<Título> precisou de 869 dias", "GTA 5 levou três dias para atingir
// US$ 1 bilhão, enquanto Vingadores: Ultimato precisou de cinco dias" (por extenso e duas orações na mesma frase).
// O assunto da matéria entra com 1 dia quando a fonte diz que ele passou do marco em dinheiro já no primeiro dia.
const TEMPO = /(\d{1,3}(?:\.\d{3})*|\d+)\s+(dias?|semanas?|meses|m[eê]s|anos?)\b/i;
const UNID = { dia: 'dias', dias: 'dias', semana: 'semanas', semanas: 'semanas', mes: 'meses', 'mês': 'meses', meses: 'meses', ano: 'anos', anos: 'anos' };
const VERBO_TEMPO = /\b(atinge|atingiu|alcança|alcançou|chega|chegou|bateu|vendeu|precisou de|levou|demorou|ultrapassa|ultrapassou|supera|superou|passou|somou|cruzou|registrou)\b/i;
const MARCA = /((?:US\$|R\$)\s?\d+(?:,\d+)?\s+(?:milhões|milhão|bilhões|bilhão)|\d+(?:,\d+)?\s+(?:milhões|milhão|mil|bilhões|bilhão)(?:\s+de\s+[\p{L}]+)?)/u;
const ESTIMA = /\b(estimativa|estima|estimad[oa]s?|segundo (?:a|o) (?:agência|consultoria|empresa de pesquisa)|de acordo com (?:a|o) (?:agência|consultoria))\b/i;
const oracoes = (f) => f.split(/,\s*(?:enquanto|ao passo que|mas|já)\s+|;\s+/i);
// Item de uma oração: "<Sujeito> levou N dias". null se a oração não mede tempo até um marco.
function itemDeTempo(f) {
  const t = f.match(TEMPO);
  const v = f.match(VERBO_TEMPO);
  if (!t || !v || v.index > t.index) return null;
  const rotulo = sujeitoAntes(f.slice(0, v.index));
  return rotulo && rotulo.length <= 40 ? { rotulo, valor: Number(t[1].replace(/\./g, '')), unidade: UNID[t[2].toLowerCase()] } : null;
}
// "60 milhões de cópias" e "a mesma marca de 60 milhões" são o mesmo marco.
const chaveMarco = (marca, unidade) => `${/\$/.test(marca) ? '$' : ''}${marca ? valorNum(marca) : ''}|${unidade}`;
// Um grupo por marco: a oração sem marco herda o da oração anterior da mesma frase ("enquanto X precisou de...").
function gruposDeTempo(text) {
  const grupos = new Map();
  for (const frase of frases(text)) {
    // Número de estimativa (agência, consultoria) fica marcado: o leitor vê que não é dado oficial (#266).
    const estimado = ESTIMA.test(frase);
    let herdada = '';
    for (const f of oracoes(frase)) {
      const propria = f.match(MARCA)?.[1] || '';
      herdada = propria || herdada;
      const item = itemDeTempo(f);
      if (!item) continue;
      const chave = chaveMarco(herdada, item.unidade);
      const g = grupos.get(chave) || { marca: herdada, unidade: item.unidade, itens: [] };
      if (herdada.length > g.marca.length) g.marca = herdada;
      if (!g.itens.some((i) => i.rotulo === item.rotulo)) g.itens.push({ rotulo: item.rotulo, valor: item.valor, ...(estimado ? { estimado } : {}) });
      grupos.set(chave, g);
    }
  }
  return [...grupos.values()];
}
// "US$ 3,79 bilhões de receita no primeiro dia": o assunto passou de "US$ 1 bilhão" em 1 dia.
const VALOR_US = /(?:US|R)\$\s?\d+(?:,\d+)?\s+(?:milhões|milhão|bilhões|bilhão)/gu;
function assuntoNoPrimeiroDia({ marca, unidade, itens }, text) {
  if (unidade !== 'dias' || !/^(US|R)\$/.test(marca)) return null;
  const a = assuntoComValor(text);
  if (!a || itens.some((i) => i.rotulo === a.nome)) return null;
  const alvo = valorNum(marca);
  const dia1 = frases(text).some((f) => /\b1 dia\b/i.test(f) && (f.match(VALOR_US) || []).some((m) => valorNum(m) >= alvo));
  return dia1 ? { rotulo: a.nome, valor: 1 } : null;
}
export function tempoCandidates(text = '') {
  text = tempoPorExtenso(text);
  // Fica o grupo com mais itens; no empate, o marco em dinheiro.
  const melhor = gruposDeTempo(text).sort((x, y) => y.itens.length - x.itens.length || /\$/.test(y.marca) - /\$/.test(x.marca))[0];
  if (!melhor) return [];
  const extra = assuntoNoPrimeiroDia(melhor, text);
  const itens = extra ? [extra, ...melhor.itens] : melhor.itens;
  if (itens.length < 2) return [];
  const { marca, unidade } = melhor;
  return [{ component: 'Barras', titulo: marca ? `Quanto tempo até ${marca}` : `Tempo até o marco, em ${unidade}`, unidade, itens }];
}

// Números de uma frase (Douglas, 14/12: "Números oficiais da Take-Two" ficou sem nada desenhado): 2+ quantidades
// na MESMA frase ("32,5 milhões de cópias em pré-venda ... e US$ 3,79 bilhões de receita no primeiro dia") viram
// cards. Só a mesma frase: números de frases diferentes costumam ser de assuntos diferentes.
const QTD = /((?:US\$|R\$|€)\s?)?(\d+(?:[.,]\d+)?)\s+(milhões|milhão|bilhões|bilhão|mil)\s+de\s+((?:[\p{L}-]+\s?){1,6})/giu;
const PARA = new Set(['e', 'antes', 'depois', 'que', 'recorde', 'para', 'enquanto', 'com', 'mas', 'segundo']);
function rotuloDe(resto) {
  const palavras = [];
  for (const w of resto.trim().split(/\s+/)) {
    if (PARA.has(w.toLowerCase()) || palavras.length >= 4) break;
    palavras.push(w);
  }
  while (palavras.length && /^(em|no|na|do|da|de|dos|das|o|a)$/i.test(palavras.at(-1))) palavras.pop();
  return palavras.join(' ');
}
export function numerosCandidates(text = '') {
  for (const f of frases(text)) {
    const itens = [...f.matchAll(QTD)]
      .map((m) => ({ valor: `${m[1] ? m[1].trim() + ' ' : ''}${m[2]} ${m[3]}`, rotulo: rotuloDe(m[4]) }))
      .filter((i, k, a) => i.rotulo && a.findIndex((x) => x.rotulo === i.rotulo) === k);
    if (itens.length >= 2) return [{ component: 'Numeros', itens: itens.slice(0, 4) }];
  }
  return [];
}

// Valor numérico de "520 milhões", "82,9 milhões", "US$ 1 bilhão" (para ordenar o ranking).
const ESCALA = { mil: 1e3, milhao: 1e6, milhoes: 1e6, bilhao: 1e9, bilhoes: 1e9 };
export function valorNum(v = '') {
  const m = String(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().match(/(\d+(?:[.,]\d+)?)\s*(milhoes|milhao|bilhoes|bilhao|mil)?/);
  return m ? Number(m[1].replace(',', '.')) * (ESCALA[m[2]] || 1) : null;
}

// O assunto da matéria entra no ranking que ele persegue (Douglas, 14/12: "o TOP 9 não mostra o GTA 6, que é o
// principal da matéria"). A frase "<Título> atingiu 60 milhões de cópias" dá nome e valor; ele entra na posição do
// valor e fica marcado (destaque). Só quando todos os valores do ranking são números comparáveis.
const VERBO_MARCA = /(.{2,80}?)\s+(?:(?:já|ainda|agora|também)\s+)?(?:atinge|atingiu|alcança|alcançou|chega a|chegou a|vende|vendeu|ultrapassa|ultrapassou|supera|superou|soma|somou|bateu|passou de|passa de)\s+(?:a marca de\s+)?(\d+(?:,\d+)?\s+(?:milhões|milhão|bilhões|bilhão|mil))\b/iu;
export function assuntoComValor(text) {
  for (const f of frases(text)) {
    const m = limpa(f.split(/[,;]\s*/).find((p) => VERBO_MARCA.test(p)) || '').match(VERBO_MARCA);
    if (!m) continue;
    // "A agência X estima que GTA 6 já vendeu": o sujeito é o nome depois do último "que".
    const nome = sujeitoAntes(m[1].split(/\bque\s+/).pop());
    if (nome) return { nome, valor: m[2] };
  }
  return null;
}
// Escala do valor ("60 milhões" -> "milhoes"); null sem palavra de escala.
const escalaDe = (v = '') => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/\d\s*(milhoes|milhao|bilhoes|bilhao|mil)\b/)?.[1] || null;
const RAIZ = { milhoes: 'milh', milhao: 'milh', bilhoes: 'bilh', bilhao: 'bilh', mil: 'mil' };
// Valor do assunto na escala da lista. Lista sem palavra de escala ("520", "425") com a escala no título/unidade
// ("em milhões de cópias"): o assunto entra só com o número ("60"). Sem como comparar: null (fica fora).
function valorNaEscala(b, itens, valor) {
  const s = escalaDe(valor);
  if (!s || itens.some((i) => escalaDe(i.valor))) return { v: valorNum(valor), valor };
  const rotulo = `${b.unidade || ''} ${b.titulo || ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (!rotulo.includes(RAIZ[s])) return null;
  const num = String(valor).match(/\d+(?:,\d+)?/)[0];
  return { v: Number(num.replace(',', '.')), valor: num };
}
// Posição real (Douglas, 15/12: "meteu o GTA como o primeiro"): "60 milhões" era comparado com "520" (milhões
// implícitos no título) e passava na frente. O destaque nunca muda a ordem; abaixo do último, fica fora do top.
export function rankingComAssunto(blocos, text = '') {
  const a = assuntoComValor(text);
  if (!a) return blocos;
  return blocos.map((b) => {
    if (b?.component !== 'Ranking' || !Array.isArray(b.itens) || b.itens.length < 3) return b;
    const itens = b.itens.filter((i) => i && typeof i.nome === 'string');
    if (itens.some((i) => i.nome.toLowerCase() === a.nome.toLowerCase())) return { ...b, destaque: itens.find((i) => i.nome.toLowerCase() === a.nome.toLowerCase()).nome };
    const nums = itens.map((i) => valorNum(i.valor));
    if (nums.some((n) => n === null)) return b;
    const alvo = valorNaEscala(b, itens, a.valor);
    if (!alvo || alvo.v === null) return b;
    const pos = nums.findIndex((n) => alvo.v > n);
    const novo = [...itens];
    novo.splice(pos < 0 ? novo.length : pos, 0, { nome: a.nome, valor: alvo.valor });
    return { ...b, itens: novo, destaque: a.nome, ...(pos < 0 ? { foraDoTop: true } : {}) };
  });
}

// Uma premiação só, com todas as categorias (Douglas, 14/12: o bloco mostrava só a categoria perdida). A IA e o
// motor podem propor Premiacao diferentes; o plano fica com um bloco de cada componente, então elas se juntam aqui:
// a com mais categorias manda no título, e as categorias das outras entram sem repetir.
const chave = (s = '') => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
export function mesclaPremiacao(blocos) {
  const prems = blocos.filter((b) => b?.component === 'Premiacao' && Array.isArray(b.categorias));
  if (prems.length < 2) return blocos;
  const base = [...prems].sort((x, y) => y.categorias.length - x.categorias.length)[0];
  const categorias = [];
  for (const p of [base, ...prems.filter((p) => p !== base)]) {
    for (const k of p.categorias) {
      const i = categorias.findIndex((x) => chave(x?.categoria) === chave(k?.categoria));
      if (i < 0) categorias.push(k);
      else if (!categorias[i].vencedor && k?.vencedor) categorias[i] = { ...categorias[i], vencedor: k.vencedor };
    }
  }
  const outra = prems.find((p) => p !== base && p.evento);
  const total = Math.max(0, ...prems.map((p) => Number(p.total) || 0));
  const junto = { ...base, ...(!base.evento && outra ? { evento: outra.evento } : {}), ...(total ? { total } : {}), categorias: categorias.slice(0, 8) };
  const primeira = blocos.indexOf(prems[0]);
  return blocos.flatMap((b, i) => (b?.component !== 'Premiacao' ? [b] : i === primeira ? [{ ...junto, ...(prems[0].apos === undefined ? {} : { apos: prems[0].apos }) }] : []));
}

export const uiFirstCandidates = (text) => [...premiacaoCandidates(text), ...tempoCandidates(text), ...numerosCandidates(text)];
