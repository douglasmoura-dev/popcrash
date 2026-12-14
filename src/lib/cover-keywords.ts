// Palavras-chave para a busca de capa no backoffice: o assunto (jogo, filme, série), não o título inteiro.
// Sem IA: usa as tags que aparecem no título (nomes próprios) e, sem elas, o maior trecho de nomes próprios do título.

const GENERIC = new Set([
  'games', 'jogos', 'jogo', 'filmes', 'filme', 'series', 'série', 'séries', 'serie', 'animes', 'anime', 'tecnologia', 'tech',
  'notícia', 'noticia', 'notícias', 'noticias', 'lançamento', 'lancamento', 'trailer', 'teaser', 'estreia', 'atualização',
  'atualizacao', 'review', 'análise', 'analise', 'rumor', 'vazamento', 'evento', 'streaming', 'cinema', 'tv', 'gameplay',
  'ps5', 'ps4', 'xbox', 'pc', 'switch', 'nintendo switch', 'playstation', 'steam', 'netflix', 'hbo', 'hbo max', 'disney+',
]);
const CONNECTORS = new Set(['of', 'the', 'and', 'de', 'do', 'da', 'dos', 'das', '&', 'e', 'a', 'o', 'no', 'na', 'vs', 'vs.']);
// Palavras que costumam abrir frase com maiúscula mas não são nome próprio.
const LEADING = new Set(['novo', 'nova', 'novos', 'novas', 'o', 'a', 'os', 'as', 'um', 'uma', 'como', 'por', 'que', 'quando', 'onde', 'após', 'apos', 'depois', 'veja', 'confira', 'oficial']);

const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const isName = (w: string) => /^[\p{Lu}\p{N}]/u.test(w);

// Maior sequência de palavras com maiúscula ou número ("Resident Evil Requiem", "The Last of Us").
export function properNounRun(title: string): string {
  const words = title.replace(/[“”"'‘’«»]/g, ' ').split(/[\s:|–—,!?()]+/).filter(Boolean);
  let best: string[] = [];
  let cur: string[] = [];
  let start = 0;
  const flush = () => {
    // Primeira palavra da frase sempre vem com maiúscula: "Gravações de The Last of Us" vira "The Last of Us".
    if (start === 0 && cur.length > 2 && CONNECTORS.has(cur[1].toLowerCase())) cur = cur.slice(2);
    while (cur.length && CONNECTORS.has(cur[cur.length - 1].toLowerCase())) cur.pop();
    if (cur.length > best.length) best = cur;
    cur = [];
  };
  words.forEach((w, i) => {
    if (isName(w) && !(cur.length === 0 && i === 0 && LEADING.has(w.toLowerCase()))) { if (!cur.length) start = i; cur.push(w); }
    else if (cur.length && CONNECTORS.has(w.toLowerCase())) cur.push(w);
    else flush();
  });
  flush();
  return best.join(' ');
}

export function coverKeywords(post: { title?: unknown; tags?: unknown }): string {
  const title = String(post.title ?? '');
  const t = norm(title);
  const tags = (Array.isArray(post.tags) ? post.tags : []).map((x) => String(x).trim()).filter((x) => x && !GENERIC.has(norm(x)));
  // Tag que está no título é quase sempre o nome do assunto; a mais longa ganha ("Resident Evil Requiem" > "Resident Evil").
  const inTitle = tags.filter((x) => t.includes(norm(x))).sort((a, b) => b.length - a.length);
  if (inTitle.length) return inTitle[0];
  const run = properNounRun(title);
  // Mais de 5 palavras seguidas com maiúscula = título em Title Case, não um nome: não serve.
  if (run.length > 2 && run.split(' ').length <= 5) return run;
  const tag = tags.find((x) => x.split(/\s+/).length <= 4);
  if (tag) return tag;
  return significant(title.split(/[:|–—]/)[0]);
}

// Último recurso: até 4 palavras com conteúdo do começo do título (nunca a frase inteira).
const STOP = new Set([...CONNECTORS, ...LEADING, 'ganha', 'anuncia', 'revela', 'confirma', 'chega', 'tem', 'vai', 'para', 'com', 'em', 'um', 'uma', 'os', 'as', 'é', 'se', 'ao', 'aos', 'nos', 'nas', 'pelo', 'pela']);
export function significant(text: string): string {
  return text.split(/\s+/).filter((w) => w.length > 1 && !STOP.has(norm(w).replace(/[^\p{L}\p{N}]/gu, ''))).slice(0, 4).join(' ');
}
