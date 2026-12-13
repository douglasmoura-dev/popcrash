// Plano visual por matéria (Visual First, issue #51). Roda na geração (fill-news), nunca por visita.
// Recebe os blocos que a IA propôs e decide, de forma determinística, quais ficam: só os que o nicho usa,
// sem redundância (mesmos dados em dois blocos), sem excesso, e posicionados perto do parágrafo que fala daquilo.
// A validação de fatos contra a fonte continua em a2ui.mjs (buildSurface).

// Componentes por nicho (rollout por nicho: A2UI_NICHES escolhe quais nichos recebem blocos).
export const NICHE_COMPONENTS = {
  games: ['FichaJogo', 'Barras', 'Tabela', 'Numeros', 'Calendario', 'Cronologia', 'Comparacao', 'Destaques', 'Elenco', 'Quiz', 'Enquete'],
  filmes: ['FichaTitulo', 'Elenco', 'Barras', 'Tabela', 'Numeros', 'Calendario', 'Cronologia', 'Comparacao', 'Destaques', 'Quiz', 'Enquete'],
  animes: ['FichaTitulo', 'Elenco', 'Barras', 'Tabela', 'Numeros', 'Calendario', 'Cronologia', 'Comparacao', 'Destaques', 'Quiz', 'Enquete'],
  cultura_pop: ['FichaTitulo', 'Elenco', 'Barras', 'Tabela', 'Numeros', 'Calendario', 'Cronologia', 'Destaques', 'Quiz', 'Enquete'],
  tech_ai: ['Tabela', 'Barras', 'Numeros', 'Comparacao', 'Cronologia', 'Destaques', 'Quiz', 'Enquete'],
};
const MAX_PLANNED = 4;
// Blocos que só complementam (resumo, quiz): não justificam visual sozinhos.
const EXTRA = new Set(['Destaques', 'Quiz', 'Enquete']);
// Ordem de valor informativo: dado estruturado primeiro, resumo por último.
const VALUE = ['Barras', 'Tabela', 'FichaJogo', 'FichaTitulo', 'Calendario', 'Cronologia', 'Elenco', 'Comparacao', 'Numeros', 'Destaques', 'Quiz', 'Enquete'];

const norm = (s = '') => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const nums = (v) => (String(v).match(/\d+(?:[.,]\d+)*/g) || []).map((n) => n.replace(/[.,]/g, ''));

// Nomes que um bloco cita (para achar o parágrafo e detectar redundância).
export function blockEntities(b) {
  const out = [b.nome, b.esquerda?.rotulo, b.direita?.rotulo];
  for (const i of b.itens || []) out.push(typeof i === 'string' ? null : i.rotulo || i.nome);
  for (const l of b.linhas || []) out.push(l?.[0]);
  for (const p of b.pessoas || []) out.push(p.nome);
  return out.filter((x) => typeof x === 'string' && x.trim());
}
const blockNumbers = (b) => new Set([
  ...(b.itens || []).flatMap((i) => (typeof i === 'object' ? nums(i.valor) : [])),
  ...(b.linhas || []).flatMap((l) => l.slice(1).flatMap(nums)),
]);

// Bloco redundante: todos os números (ou todos os nomes) dele já estão num bloco de mais valor.
function redundant(b, kept) {
  const n = blockNumbers(b);
  const e = new Set(blockEntities(b).map(norm));
  return kept.some((k) => {
    const kn = blockNumbers(k);
    const ke = new Set(blockEntities(k).map(norm));
    const sameNums = n.size > 0 && [...n].every((x) => kn.has(x));
    const sameNames = b.component === 'Comparacao' && e.size > 0 && [...e].every((x) => ke.has(x));
    return sameNums || sameNames;
  });
}

// Parágrafos (texto) do content gerado, na ordem em que o site conta (subtítulo não conta).
export function paragraphs(html = '') {
  return [...String(html).matchAll(/<(p|ul|ol|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => norm(m[2].replace(/<[^>]+>/g, ' ')));
}

// Posição: o parágrafo onde o primeiro nome do bloco aparece; Destaques vai no fim; sem pista, espalha.
function place(b, paras, i, count) {
  if (Number.isInteger(b.apos)) return b.apos;
  if (EXTRA.has(b.component)) return paras.length;
  const names = blockEntities(b).map(norm);
  const at = paras.findIndex((p) => names.some((n) => n.length > 2 && p.includes(n)));
  return at >= 0 ? at + 1 : Math.round(((i + 1) * paras.length) / (count + 1));
}

// Plano: blocos aceitos pelo nicho, por valor, sem redundância nem excesso, com posição definida.
// Matéria de um assunto só (sem dado estruturado) não ganha só Destaques/Quiz/Enquete: visual desnecessário.
/** @param {any[]} blocks @param {{ niche?: string, content?: string }} [opts] */
export function planBlocks(blocks, { niche = '', content = '' } = {}) {
  const allowed = new Set(NICHE_COMPONENTS[niche] || []);
  const candidates = (Array.isArray(blocks) ? blocks : [])
    .filter((b) => allowed.has(b?.component))
    .sort((a, b) => VALUE.indexOf(a.component) - VALUE.indexOf(b.component));
  const kept = [];
  for (const b of candidates) {
    if (kept.length >= MAX_PLANNED || kept.some((k) => k.component === b.component) || redundant(b, kept)) continue;
    kept.push(b);
  }
  if (kept.every((b) => EXTRA.has(b.component))) return [];
  const paras = paragraphs(content);
  return kept.map((b, i) => ({ ...b, apos: place(b, paras, i, kept.length) }));
}

// Nichos com blocos (feature flag). Padrão: games, filmes e animes; os demais entram por A2UI_NICHES.
export const visualNiches = (env = process.env.A2UI_NICHES) =>
  (env ?? 'games,filmes,animes').split(',').map((s) => s.trim()).filter((n) => Object.hasOwn(NICHE_COMPONENTS, n));
