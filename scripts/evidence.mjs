// Evidência factual dos blocos A2UI (issue #52): além de o número existir na fonte, ele precisa estar
// ligado à entidade certa. Regra: na frase da fonte em que o número aparece, a entidade do bloco citada mais
// perto ANTES dele tem que ser a do item (ex.: "a Embracer demitiu 1.400 e a EA cortou 670": 670 é da EA).
// Devolve também o trecho da fonte que sustenta o item (evidência guardada em @metadata do bloco).

const norm = (s = '') => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Frases da fonte com posição inicial (no texto normalizado).
function sentences(text) {
  const out = [];
  const re = /[^.!?\n]+(?:[.!?]+(?=\s|$)|$)/g;
  let m;
  // Ponto entre dígitos (1.400) não fecha frase: troca por marcador só para cortar.
  const masked = text.replace(/(\d)\.(\d)/g, '$1\u0000$2');
  while ((m = re.exec(masked))) if (m[0].trim()) out.push({ start: m.index, end: m.index + m[0].length });
  return out;
}

// Ocorrências de um nome (palavra inteira) no texto normalizado.
function nameAt(text, name) {
  const n = norm(name).trim();
  if (n.length < 2) return [];
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${esc(n)}(?![\\p{L}\\p{N}])`, 'gu');
  return [...text.matchAll(re)].map((m) => m.index);
}

// Ocorrências de um número inteiro (1.400 = 1,400 = 1400 não vira "40").
function numberAt(text, n) {
  const digits = String(n).replace(/[.,]/g, '');
  const pattern = digits.split('').join('[.,]?');
  const re = new RegExp(`(?<![\\d.,])${pattern}(?![\\d]|[.,]\\d)`, 'g');
  return [...text.matchAll(re)].map((m) => m.index);
}

const numbersOf = (v) => String(v).match(/\d+(?:[.,]\d+)*/g) || [];

// Tempo por extenso vira número ("três dias" -> "3 dias", "primeiro dia" -> "1 dia"), para o gráfico de tempo até
// um marco conferir com a fonte. Só antes de unidade de tempo: o resto do texto não muda.
const EXTENSO = { um: 1, uma: 1, dois: 2, duas: 2, 'três': 3, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12 };
export const tempoPorExtenso = (t = '') => String(t)
  .replace(/\b(primeiro|1º)\s+dia\b/giu, (m) => (/^P/.test(m) ? 'Em 1 dia' : '1 dia'))
  .replace(/\b(um|uma|dois|duas|três|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze)\s+(dias?|semanas?|meses|mês|anos?|horas?)\b/giu,
    (m, n, u) => `${EXTENSO[n.toLowerCase()]} ${u}`);

// Fonte preparada uma vez por matéria.
export function evidenceSource(source = '') {
  const text = norm(source);
  return { text, raw: source, sentences: sentences(text) };
}

const sentenceOf = (src, pos) => src.sentences.find((s) => pos >= s.start && pos < s.end);
const snippet = (src, s) => src.raw.slice(s.start, s.end).trim().slice(0, 200);

// Número seguido de "no/na/nos/em/para <entidade>" (ex.: "US$ 69,99 nos EUA", "R$ 349,90 no PS5"): a entidade logo depois é a dona.
const LINK_AFTER = /^[\d.,]+\s*(?:[\p{L}%$]+\s+)?(?:no|na|nos|nas|em|para|pelo|pela)\s+(?:(?:o|a|os|as)\s+)?/u;
function ownerRightAfter(src, at, hits) {
  const m = src.text.slice(at, at + 40).match(LINK_AFTER);
  return m ? hits.find((h) => h.p === at + m[0].length)?.e : undefined;
}

// Entidade citada mais perto antes de "at" na frase; sem nenhuma antes, a primeira depois ("1.400 demissões na Embracer").
function ownerAt(src, s, at, names) {
  const hits = names.flatMap((e) => nameAt(src.text, e).filter((p) => p >= s.start && p < s.end).map((p) => ({ e, p })));
  const after = ownerRightAfter(src, at, hits);
  if (after) return after;
  // Na mesma posição, o nome mais longo ganha ("Switch 2" e não "Switch").
  const before = hits.filter((h) => h.p < at).sort((a, b) => b.p - a.p || b.e.length - a.e.length)[0];
  return (before ?? hits.filter((h) => h.p > at).sort((a, b) => a.p - b.p || b.e.length - a.e.length)[0])?.e;
}

// O valor (número ou data) é da entidade? entities = todas as entidades do bloco (para saber quem está mais perto).
export function supports(src, entity, value, entities) {
  const [first, ...rest] = numbersOf(value);
  if (!first) return null;
  const names = [...new Set(entities.map(norm))];
  for (const at of numberAt(src.text, first)) {
    const s = sentenceOf(src, at);
    if (!s || ownerAt(src, s, at, names) !== norm(entity)) continue;
    const sentence = src.text.slice(s.start, s.end);
    if (rest.every((n) => numberAt(sentence, n).length)) return snippet(src, s);
  }
  return null;
}

// Número com a mesma unidade/qualificador da fonte (ex.: "R$ 1 trilhão" não passa se a fonte não diz "trilhão").
export function numberWithUnit(src, value) {
  const nums = numbersOf(value);
  if (!nums.length) return null;
  const words = norm(value).replace(/\d+(?:[.,]\d+)*/g, ' ').split(/[^\p{L}%$]+/u).filter((w) => w.length > 1 || w === '%');
  for (const at of numberAt(src.text, nums[0])) {
    const s = sentenceOf(src, at);
    if (!s) continue;
    const near = src.text.slice(Math.max(s.start, at - 12), Math.min(s.end, at + 40));
    if (words.every((w) => near.includes(w))) return snippet(src, s);
  }
  return null;
}

// Dois nomes na mesma frase (pessoa e papel, item e data por extenso).
export function together(src, a, b) {
  for (const p of nameAt(src.text, a)) {
    const s = sentenceOf(src, p);
    if (s && nameAt(src.text.slice(s.start, s.end), b).length) return snippet(src, s);
  }
  return null;
}

// Pessoa e papel ligados no texto: "Nome como Papel", "Nome (Papel)", "Nome, o Papel" (papel logo depois do nome)
// ou "Papel, vivido/interpretado/dublado por Nome". Mesma frase não basta ("Chalamet como Paul e Zendaya como Chani").
export function roleOf(src, person, role) {
  const r = norm(role).trim();
  for (const p of nameAt(src.text, person)) {
    const end = p + norm(person).length;
    const after = src.text.slice(end, end + 20 + r.length);
    if (nameAt(after, r).some((i) => i <= 20)) return snippet(src, sentenceOf(src, p));
    const before = src.text.slice(Math.max(0, p - 40 - r.length), p);
    if (/(vivid|interpretad|dublad|feit)[oa]s? por\s*$/.test(before) && nameAt(before, r).length) return snippet(src, sentenceOf(src, p));
  }
  return null;
}

// Uma frase da fonte com todos os números e pelo menos uma palavra (radical de 5 letras) do assunto
// (ex.: "a bilheteria foi de US$ 80 milhões para US$ 120 milhões"). Usada por Variacao (#137).
export function sameSentenceNumbers(src, values, subject = '') {
  const nums = values.flatMap((v) => numbersOf(v).slice(0, 1));
  if (nums.length !== values.length) return null;
  const keys = [...new Set(norm(subject).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4).map((w) => w.slice(0, 5)))];
  for (const at of numberAt(src.text, nums[0])) {
    const s = sentenceOf(src, at);
    if (!s) continue;
    const sentence = src.text.slice(s.start, s.end);
    if (!nums.every((n) => numberAt(sentence, n).length)) continue;
    if (keys.length && !keys.some((k) => sentence.includes(k))) continue;
    return snippet(src, s);
  }
  return null;
}
