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

const clean = (s) => String(s).replace(/[\r\n<>"]/g, ' ').slice(0, 200);

// Mesmo acontecimento já publicado? Palavras em comum só escolhem os candidatos (barato);
// quem decide é o modelo de texto, porque "KOTOR remake revelado" e "KOTOR remake vs original" são notícias diferentes.
// ask(prompt) -> texto da resposta. Devolve o título repetido ou null.
export async function findSameStory(title, recentTitles, ask) {
  const candidates = recentTitles.filter((t) => overlap(title, t) >= 0.4).slice(0, 8);
  if (!candidates.length) return null;
  const list = candidates.map((t, i) => `${i + 1}. "${clean(t)}"`).join('\n');
  const answer = await ask(
    `Notícia nova: "${clean(title)}"\nJá publicadas:\n${list}\n` +
    'A notícia nova conta o MESMO acontecimento de alguma já publicada (mesmo fato, só outra fonte)? ' +
    'Um fato diferente sobre o mesmo jogo, filme ou empresa NÃO é o mesmo acontecimento. ' +
    'Termine a resposta com o número da publicada igual, ou com NAO.',
  );
  const last = (String(answer).match(/\b(\d+|N[ÃA]O)\b/gi) || []).at(-1) || '';
  const n = Number(last);
  return Number.isInteger(n) && n >= 1 && n <= candidates.length ? candidates[n - 1] : null;
}
