// Confere se a reescrita copiou trechos da fonte: sequências de 6 palavras iguais.
const SIZE = 6;
const words = (s) => String(s).replace(/<[^>]+>/g, ' ').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .split(/[^a-z0-9]+/).filter(Boolean);

function shingles(list) {
  const out = new Set();
  for (let i = 0; i + SIZE <= list.length; i++) out.add(list.slice(i, i + SIZE).join(' '));
  return out;
}

// Parte (0 a 1) das sequências de 6 palavras da reescrita que aparecem iguais na fonte.
export function copiedShare(rewrite, source) {
  const mine = shingles(words(rewrite));
  if (!mine.size) return 0;
  const theirs = shingles(words(source));
  let hit = 0;
  for (const s of mine) if (theirs.has(s)) hit++;
  return hit / mine.size;
}

// Acima disso é cópia: só nomes próprios e citações curtas podem repetir.
export const MAX_COPIED = 0.08;
export const isCopy = (rewrite, source) => copiedShare(rewrite, source) > MAX_COPIED;
