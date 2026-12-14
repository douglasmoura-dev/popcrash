// UI First (Douglas, 14/12: "tem que ser desenhável para quem tá lendo"): fallbacks do motor para o que a IA
// deixou em parágrafo. Só propõe candidatos a partir do texto; quem valida contra a fonte é o validador do bloco
// (scripts/a2ui.mjs), o mesmo das propostas da IA. Nada é inventado: nomes, categorias e números saem do texto.
//   - Premiacao: "X levou ... com oito estatuetas, incluindo A, B e C" + "a única categoria que não venceu foi D,
//     que ficou com Y" viram categorias com vencedor (troféus do X e a perdida).
//   - Barras: o mesmo marco medido em dias/meses/anos para 2+ títulos ("GTA 6 ... em 21 dias", "GTA 5 precisou de
//     869 dias") vira um gráfico de barras.

const frases = (t) => String(t).replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú"“])/u);
const limpa = (s = '') => s.replace(/^[\s,;:]+|[\s,;:.]+$/g, '').trim();

// Sujeito: o nome logo antes do verbo, depois da última vírgula ("Na quinta-feira (11), GTA 6 levou" -> "GTA 6").
function sujeitoAntes(trecho) {
  const t = limpa(trecho.split(/[,;:]/).pop() || '');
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
    return [{ component: 'Premiacao', titulo: evento ? `Os prêmios no ${evento}` : 'Prêmios por categoria', ...(evento ? { evento } : {}), categorias: categorias.slice(0, 8) }];
  }
  return [];
}

// Tempo até um marco: "<Título> ... em 21 dias" e "<Título> precisou de 869 dias".
const TEMPO = /(\d{1,3}(?:\.\d{3})*|\d+)\s+(dias|semanas|meses|anos)\b/i;
const VERBO_TEMPO = /\b(atinge|atingiu|alcança|alcançou|chega|chegou|bateu|vendeu|precisou de|levou|demorou|ultrapassa|ultrapassou|supera|superou|passou|somou|cruzou|registrou)\b/i;
export function tempoCandidates(text = '') {
  const itens = [];
  let unidade = '';
  let marca = '';
  for (const f of frases(text)) {
    const t = f.match(TEMPO);
    const v = f.match(VERBO_TEMPO);
    if (!t || !v || v.index > t.index) continue;
    if (unidade && t[2].toLowerCase() !== unidade) continue;
    const rotulo = sujeitoAntes(f.slice(0, v.index));
    if (!rotulo || rotulo.length > 40 || itens.some((i) => i.rotulo === rotulo)) continue;
    unidade = t[2].toLowerCase();
    marca ||= f.match(/(\d+(?:,\d+)?\s+(?:milhões|milhão|mil|bilhões|bilhão)(?:\s+de\s+[\p{L}]+)?)/u)?.[1] || '';
    itens.push({ rotulo, valor: Number(t[1].replace(/\./g, '')) });
  }
  if (itens.length < 2) return [];
  return [{ component: 'Barras', titulo: marca ? `Quanto tempo até ${marca}` : `Tempo até o marco, em ${unidade}`, unidade, itens }];
}

export const uiFirstCandidates = (text) => [...premiacaoCandidates(text), ...tempoCandidates(text)];
