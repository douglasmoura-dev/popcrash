// Confere se a reescrita copiou trechos da fonte: sequências de 6 palavras iguais.
const SIZE = 6;
// Trecho longo igual (12+ palavras seguidas) já é cópia, mesmo que o resto seja próprio.
const LONG = 12;
// 21/12: fonte em português (g1, AnimeUnited) era descartada quase sempre porque a reescrita, na mesma língua, repetia
// expressões comuns ("de acordo com a empresa", "a partir do dia"). Agora uma sequência de 6 palavras só conta como
// cópia se tiver 3+ palavras de conteúdo (fora da lista abaixo). A regra das 12 palavras seguidas continua igual.
const MIN_CONTENT = 3;
const STOP = new Set(`a o as os um uma uns umas de do da dos das d em no na nos nas num numa por pelo pela pelos pelas para pra pro
com sem sob sobre entre ate apos desde contra ao aos e ou mas nem que se como quando onde quem qual quais cujo cuja ja nao sim
mais menos muito muita muitos muitas pouco pouca tambem ainda so apenas bem mal mesmo mesma ser sao foi foram era eram sera serao
seja sejam sido estar esta estao estava estavam esteve ter tem tinha tiveram teve tera ha haver havia vai vao ir sua seu suas seus
ele ela eles elas isso isto esse essa esses essas este estes estas aquele aquela lhe lhes nos me te voce voces todo toda todos todas
outro outra outros outras cada ano anos dia dias vez vezes partir acordo segundo the of and to in on for with by at from is are was
were be been it its this that as an or`.split(/\s+/));
// Teto de tamanho (texto do modelo é não confiável): 60 mil caracteres cobrem qualquer matéria e a fonte (6 mil).
const MAX_CHARS = 60_000;
const words = (s) => String(s).slice(0, MAX_CHARS).replace(/<[^>]+>/g, ' ').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .split(/[^a-z0-9]+/).filter(Boolean);
// Citações curtas entre aspas (até 40 palavras) são permitidas: saem da conta nos dois textos.
const semCitacoes = (s) => String(s).slice(0, MAX_CHARS).replace(/["“”«»]([^"“”«»]{1,400})["“”«»]/g, (m, q) => (q.split(/\s+/).length <= 40 ? ' ' : m));

function shingles(list, size = SIZE, minContent = 0) {
  const out = new Set();
  for (let i = 0; i + size <= list.length; i++) {
    const w = list.slice(i, i + size);
    if (minContent && w.filter((x) => !STOP.has(x)).length < minContent) continue;
    out.add(w.join(' '));
  }
  return out;
}

// Parte (0 a 1) das sequências de 6 palavras (com conteúdo) da reescrita que aparecem iguais na fonte.
export function copiedShare(rewrite, source) {
  const mine = shingles(words(semCitacoes(rewrite)), SIZE, MIN_CONTENT);
  if (!mine.size) return 0;
  const theirs = shingles(words(semCitacoes(source)), SIZE, MIN_CONTENT);
  let hit = 0;
  for (const s of mine) if (theirs.has(s)) hit++;
  return hit / mine.size;
}

// Acima disso é cópia: só nomes próprios e citações curtas podem repetir.
export const MAX_COPIED = 0.08;
// true se a reescrita repete um trecho de 12+ palavras seguidas da fonte (fora de citação curta).
export function hasLongCopy(rewrite, source) {
  const theirs = shingles(words(semCitacoes(source)), LONG);
  for (const s of shingles(words(semCitacoes(rewrite)), LONG)) if (theirs.has(s)) return true;
  return false;
}

export const isCopy = (rewrite, source) => copiedShare(rewrite, source) > MAX_COPIED || hasLongCopy(rewrite, source);

// Trechos copiados (sequências de 6+ palavras emendadas), para a nova tentativa saber o que reescrever. Até `max`.
export function copiedExcerpts(rewrite, source, max = 8) {
  const list = words(semCitacoes(rewrite));
  const theirs = shingles(words(semCitacoes(source)), SIZE, MIN_CONTENT);
  const out = [];
  let ini = -1;
  let fim = -1;
  const fecha = () => { if (ini >= 0) out.push(list.slice(ini, fim).join(' ')); ini = -1; };
  for (let i = 0; i + SIZE <= list.length; i++) {
    if (theirs.has(list.slice(i, i + SIZE).join(' '))) {
      if (ini < 0 || i > fim) { fecha(); ini = i; }
      fim = i + SIZE;
    }
  }
  fecha();
  return out.slice(0, max);
}
