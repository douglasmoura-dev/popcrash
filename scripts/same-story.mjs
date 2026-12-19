// Detecta notícia repetida vinda de outra fonte: compara o título reescrito com os títulos recentes.
const STOP = new Set(('a o as os de da do das dos e em no na nos nas um uma para por com sem que se ao aos ' +
  'the of and to in on for with ganha novo nova sobre mais apos após ja já diz').split(' '));

export function words(title) {
  return new Set(String(title).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w)));
}

// Parte das palavras do título menor que aparecem no outro (0 a 1).
export function overlap(a, b) {
  const A = words(a), B = words(b);
  const small = A.size <= B.size ? A : B, big = small === A ? B : A;
  if (small.size < 3) return 0;
  let hit = 0;
  for (const w of small) if (big.has(w)) hit++;
  return hit / small.size;
}

// Parte das palavras do título MAIOR que aparecem no outro (0 a 1): alto só quando os dois títulos são quase iguais.
export function similar(a, b) {
  const A = words(a), B = words(b);
  const size = Math.max(A.size, B.size);
  if (Math.min(A.size, B.size) < 3) return 0;
  let hit = 0;
  for (const w of A) if (B.has(w)) hit++;
  return hit / size;
}

const clean = (s) => String(s).replace(/[\r\n<>"]/g, ' ').slice(0, 200);

// Mesmo acontecimento já publicado? Palavras em comum só escolhem os candidatos (barato);
// quem decide é o modelo de texto, porque "KOTOR remake revelado" e "KOTOR remake vs original" são notícias diferentes.
// ask(prompt) -> texto da resposta. Devolve o título repetido ou null.
// Título igual ou quase igual (90%+ das palavras): repetida sem perguntar ao modelo. Duas "Judas ganha trailer de
// gameplay..." passaram em 12/12 porque a decisão ficava só com o modelo (e erro dele deixava passar).
export const NEAR_SAME = 0.9;

// Quase todas as palavras do título menor (80%+, com 5+ palavras) estão no outro: mesmo fato contado com outro verbo.
// "Xbox e Skydance confirmam filme de Halo e série de Warcraft" x "Skydance amplia parceria com Xbox para filme de
// Halo e série de Warcraft" passaram em 19/12 (similar 0,75; o modelo disse que não era o mesmo).
export const SAME_FACT = 0.8;
export function sameFact(a, b) {
  return Math.min(words(a).size, words(b).size) >= 5 && overlap(a, b) >= SAME_FACT;
}

// Sem resposta do modelo, candidata forte assim conta como repetida: melhor pular uma notícia que publicar duas vezes.
export const FAIL_CLOSED = 0.7;

export async function findSameStory(title, recentTitles, ask) {
  const twin = recentTitles.find((t) => similar(title, t) >= NEAR_SAME || sameFact(title, t));
  if (twin) return twin;
  // Mais parecidas primeiro: na ordem do banco, a repetida podia ficar fora das 8.
  const candidates = recentTitles.map((t) => [overlap(title, t), t]).filter(([o]) => o >= 0.4)
    .sort((a, b) => b[0] - a[0]).slice(0, 8);
  if (!candidates.length) return null;
  const list = candidates.map(([, t], i) => `${i + 1}. "${clean(t)}"`).join('\n');
  let answer;
  try {
    answer = await ask(
      `Notícia nova: "${clean(title)}"\nJá publicadas:\n${list}\n` +
      'A notícia nova conta o MESMO acontecimento de alguma já publicada (mesmo fato, só outra fonte ou outras palavras)? ' +
      'Mesmo anúncio com outro verbo (confirma, anuncia, amplia parceria) ou outro foco no título É o mesmo acontecimento. ' +
      'Um fato diferente sobre o mesmo jogo, filme ou empresa NÃO é o mesmo acontecimento. ' +
      'Termine a resposta com o número da publicada igual, ou com NAO.',
    );
  } catch (e) {
    if (candidates[0][0] >= FAIL_CLOSED) return candidates[0][1];
    throw e;
  }
  const last = (String(answer).match(/\b(\d+|N[ÃA]O)\b/gi) || []).at(-1) || '';
  const n = Number(last);
  return Number.isInteger(n) && n >= 1 && n <= candidates.length ? candidates[n - 1][1] : null;
}

// Pares de matérias com título quase igual (mesmo acontecimento provável), para a varredura do posts-admin.
// rows: [{ id, title, created_at }]. Devolve [{ keep, dupe }]: fica a mais antiga.
export function nearDuplicates(rows, min = 0.8) {
  const sorted = [...rows].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const out = [];
  const taken = new Set();
  for (let i = 0; i < sorted.length; i++) {
    if (taken.has(sorted[i].id)) continue;
    for (let j = i + 1; j < sorted.length; j++) {
      if (taken.has(sorted[j].id)) continue;
      if (similar(sorted[i].title, sorted[j].title) >= min || sameFact(sorted[i].title, sorted[j].title)) {
        out.push({ keep: sorted[i], dupe: sorted[j] });
        taken.add(sorted[j].id);
      }
    }
  }
  return out;
}
