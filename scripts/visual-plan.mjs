// Plano visual por matéria (Visual First, issue #51). Roda na geração (fill-news), nunca por visita.
// Recebe os blocos que a IA propôs e decide, de forma determinística, quais ficam: só os que o nicho usa,
// sem redundância (mesmos dados em dois blocos), sem excesso, e posicionados perto do parágrafo que fala daquilo.
// A validação de fatos contra a fonte continua em a2ui.mjs (buildSurface).

import { NICHES, nicheComponents, valueOf, intentsOf } from './a2ui-catalog.mjs';

// Componentes por nicho, vindos do registro do catálogo (A2UI_NICHES escolhe quais nichos recebem blocos).
export const NICHE_COMPONENTS = Object.fromEntries(NICHES.map((n) => [n, nicheComponents(n)]));
const MAX_PLANNED = 5;
// Mesma intenção editorial (ex.: comparar) no máximo 2 vezes: seleção por intenção, não por widget.
const MAX_PER_INTENT = 2;
// Blocos que só complementam (resumo, quiz): não justificam visual sozinhos.
const EXTRA = new Set(['Destaques', 'Quiz', 'Enquete']);

const norm = (s = '') => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const nums = (v) => (String(v).match(/\d+(?:[.,]\d+)*/g) || []).map((n) => n.replace(/[.,]/g, ''));

// Nomes que um bloco cita (para achar o parágrafo e detectar redundância).
export function blockEntities(b) {
  if (b.component === 'Secao') return (b.filhos || []).flatMap(blockEntities);
  const out = [b.nome, b.esquerda?.rotulo, b.direita?.rotulo];
  for (const i of b.itens || []) out.push(typeof i === 'string' ? null : i.rotulo || i.nome || i.veiculo || i.metrica);
  out.push(b.autor);
  for (const l of b.linhas || []) out.push(l?.[0]);
  for (const p of b.pessoas || []) out.push(p.nome);
  return out.filter((x) => typeof x === 'string' && x.trim());
}
const blockNumbers = (b) => (b.component === 'Secao' ? new Set((b.filhos || []).flatMap((f) => [...blockNumbers(f)])) : new Set([
  ...(b.pontos || []).flatMap((p) => nums(p.valor)),
  ...(b.itens || []).flatMap((i) => (typeof i === 'object' ? [...nums(i.valor), ...(i.antes === undefined ? [] : [...nums(i.antes), ...nums(i.depois)])] : [])),
  ...(b.linhas || []).flatMap((l) => l.slice(1).flatMap(nums)),
]));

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
    .map((b) => (b?.component === 'Secao' ? secaoFor(b, allowed) : b))
    .filter((b) => b && allowed.has(b.component) || b?.component === 'Secao')
    .sort((a, b) => rank(a) - rank(b));
  const kept = [];
  for (const b of candidates) if (fitsPlan(b, kept)) kept.push(b);
  // Destaques com impacto por público (#138) já é informação própria, não só complemento.
  if (leavesOf(kept).every((b) => EXTRA.has(b.component) && !b.impactos?.length)) return [];
  const paras = paragraphs(content);
  return kept.map((b, i) => ({ ...b, apos: place(b, paras, i, kept.length) }));
}

const leavesOf = (blocks) => blocks.flatMap((b) => (b.component === 'Secao' ? b.filhos : [b]));
const rank = (b) => Math.min(...leavesOf([b]).map((f) => valueOf(f.component)));
// Secao: só filhos que o nicho usa; com menos de 2, vira o próprio filho (ou some).
function secaoFor(b, allowed) {
  const filhos = (Array.isArray(b.filhos) ? b.filhos : []).filter((f) => allowed.has(f?.component));
  if (filhos.length >= 2) return { ...b, filhos };
  return filhos[0] ? { ...filhos[0], ...(Number.isInteger(b.apos) ? { apos: b.apos } : {}) } : null;
}
// Cabe no plano: limite de blocos, um de cada componente, até 2 por intenção e sem redundância.
function fitsPlan(b, kept) {
  const mine = leavesOf([b]);
  const have = leavesOf(kept);
  if (have.length + mine.length > MAX_PLANNED) return false;
  if (mine.some((m) => have.some((k) => k.component === m.component))) return false;
  const intents = (list) => list.flatMap((x) => intentsOf(x.component));
  const used = intents(have);
  if (intents(mine).some((i) => used.filter((u) => u === i).length >= MAX_PER_INTENT)) return false;
  return !redundant(b, kept);
}

// Nichos com blocos (feature flag). Padrão: todos; A2UI_NICHES restringe.
export const visualNiches = (env = process.env.A2UI_NICHES) =>
  (env ?? NICHES.join(',')).split(',').map((s) => s.trim()).filter((n) => Object.hasOwn(NICHE_COMPONENTS, n));
