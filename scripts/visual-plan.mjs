// Plano visual por matéria (Visual First, issue #51). Roda na geração (fill-news), nunca por visita.
// Recebe os blocos que a IA propôs e decide, de forma determinística, quais ficam: só os que o nicho usa,
// sem redundância (mesmos dados em dois blocos), sem excesso, e posicionados perto do parágrafo que fala daquilo.
// A validação de fatos contra a fonte continua em a2ui.mjs (buildSurface).

import { NICHES, nicheComponents, valueOf, intentsOf, CONTAINERS, containerOf, isNav, isLayout, leaves as leavesOf, escolherLayout, pesoDe, CARTOES } from './a2ui-catalog.mjs';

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
  if (CONTAINERS.has(b.component)) return (b.filhos || []).flatMap(blockEntities);
  const out = [b.nome, b.esquerda?.rotulo, b.direita?.rotulo];
  for (const i of b.itens || []) out.push(typeof i === 'string' ? null : i.rotulo || i.nome || i.veiculo || i.metrica);
  out.push(b.autor);
  for (const l of b.linhas || []) out.push(l?.[0]);
  for (const p of b.pessoas || []) out.push(p.nome);
  return out.filter((x) => typeof x === 'string' && x.trim());
}
const blockNumbers = (b) => (CONTAINERS.has(b.component) ? new Set((b.filhos || []).flatMap((f) => [...blockNumbers(f)])) : new Set([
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
// Composição editorial (#144): orçamento visual pelo tamanho do texto, bloco que só repete o texto sai, e ritmo
// (dois blocos nunca no mesmo parágrafo; o de mais valor fica no lugar dele, os outros descem).
/** @param {any[]} blocks @param {{ niche?: string, content?: string }} [opts] @returns {any[]} */
export function planBlocks(blocks, { niche = '', content = '' } = {}) {
  const allowed = new Set(NICHE_COMPONENTS[niche] || []);
  const paras = paragraphs(content);
  const candidates = (Array.isArray(blocks) ? blocks : [])
    .map((b) => (CONTAINERS.has(b?.component) ? containerFor(b, allowed) : b))
    .filter((b) => b && (allowed.has(b.component) || CONTAINERS.has(b.component)))
    .filter((b) => !repeteTexto(b, paras));
  const ordered = emAbas(candidates).sort((a, b) => rank(a) - rank(b));
  const max = orcamento(paras);
  const kept = [];
  for (const b of ordered) if (fitsPlan(b, kept, max)) kept.push(b);
  // Destaques com impacto por público (#138) já é informação própria, não só complemento.
  if (leavesOf(kept).every((b) => EXTRA.has(b.component) && !b.impactos?.length)) return [];
  const placed = kept.map((b, i) => ({ ...b, apos: place(b, paras, i, kept.length) }));
  return ritmo(comporSecoes(placed.map(relayout), paras.length), paras.length);
}

// #196: o motor decide o layout de toda Secao (a da IA também, inclusive dentro de Abas), pelos filhos.
const relayout = (b) => (isLayout(b.component) ? escolherLayout(b) : isNav(b.component) ? { ...b, filhos: b.filhos.map(relayout) } : b);

// #196: composição automática. Blocos soltos que caem no MESMO parágrafo (falam da mesma coisa) viram uma Secao com o
// layout que o código escolhe, em vez de o ritmo (#144) empurrar um deles para baixo: ficha + números = split, gráfico + 2 cartões = bento, cartões = row,
// 2 cartões com imagem = overlay. Não junta 2 largos (pilha não ganha nada), nem resumo/quiz/enquete/mídia.
// Não muda o que foi selecionado (orçamento igual): só o arranjo; a Secao fica no parágrafo do primeiro bloco.
const SOZINHOS = new Set(['Destaques', 'Quiz', 'Enquete', 'Trailer', 'Galeria', 'Simulador', 'TierList']);
const MAX_GRUPO = 4;
const livre = (b) => !CONTAINERS.has(b.component) && !SOZINHOS.has(b.component) && Number.isInteger(b.apos);
const largos = (g, planned) => g.filter((j) => pesoDe(planned[j].component) === 'largo').length;
// Cabe no grupo: mesmo parágrafo, até MAX_GRUPO e no máximo 1 largo.
function cabeNoGrupo(g, b, planned) {
  if (!g || g.length >= MAX_GRUPO) return false;
  if (b.apos !== planned[g[g.length - 1]].apos) return false;
  return !(largos(g, planned) && pesoDe(b.component) === 'largo');
}
// Índices dos blocos soltos, agrupados por parágrafo (ordem do texto).
function grupos(planned) {
  const ordem = planned.map((b, i) => i).filter((i) => livre(planned[i])).sort((a, b) => planned[a].apos - planned[b].apos || a - b);
  const out = [];
  for (const i of ordem) {
    const g = out[out.length - 1];
    if (cabeNoGrupo(g, planned[i], planned)) g.push(i); else out.push([i]);
  }
  return out.filter((g) => g.length >= 2);
}
// Overlay: 2 cartões e um deles pediu imagem; a imagem sobe para a Secao (fica atrás dos cartões).
function secaoDoGrupo(filhos) {
  const cartoes = filhos.length === 2 && filhos.every((f) => CARTOES.has(f.component));
  const dono = cartoes ? filhos.find((f) => f.imagem) : null;
  if (!dono) return escolherLayout({ component: 'Secao', titulo: '', filhos });
  const semImagem = filhos.map((f) => (f === dono ? (({ imagem, ...r }) => r)(f) : f));
  return escolherLayout({ component: 'Secao', titulo: '', filhos: semImagem, imagem: dono.imagem });
}
function comporSecoes(planned, total) {
  if (!total) return planned; // sem texto (reconstrução, testes), posição não é pista editorial
  const secaoDe = new Map();
  for (const g of grupos(planned)) {
    const secao = secaoDoGrupo(g.map((i) => { const { apos, ...f } = planned[i]; return f; }));
    if (secao.layout === 'stack' || secao.filhos.length < g.length) continue;
    secaoDe.set(g[0], { ...secao, apos: planned[g[0]].apos });
    for (const i of g.slice(1)) secaoDe.set(i, null);
  }
  return planned.flatMap((b, i) => (!secaoDe.has(i) ? [b] : secaoDe.get(i) ? [secaoDe.get(i)] : []));
}

// Abas de informação (#197): 3 ou mais blocos de referência sobre a mesma obra (sinopse, elenco, onde assistir,
// ficha...) soltos no texto viram um bloco Abas (um painel por bloco, na ordem abaixo), no lugar do primeiro deles.
// Se a IA já mandou Abas, nada muda. Rótulo de cada aba vem do código (ABA_ROTULO).
const ABAS = ['Sinopse', 'FichaTitulo', 'FichaJogo', 'Elenco', 'OndeAssistir', 'Episodios', 'Personagens', 'Requisitos', 'Notas'];
const MIN_ABAS_AUTO = 3;
function emAbas(blocks) {
  if (blocks.some((b) => isNav(b.component))) return blocks;
  const info = blocks.filter((b) => ABAS.includes(b.component))
    .sort((a, b) => ABAS.indexOf(a.component) - ABAS.indexOf(b.component))
    .filter((b, i, a) => a.findIndex((x) => x.component === b.component) === i)
    .filter((b, i, a) => !(b.component === 'FichaJogo' && a.some((x) => x.component === 'FichaTitulo')))
  ;
  if (info.length < MIN_ABAS_AUTO) return blocks;
  // Mais blocos do que abas (#196): os compactos que sobram entram no painel da ficha como uma Secao (composição
  // dentro da aba), no layout que o código escolhe; o que não cabe fica fora das abas, solto no texto.
  const sobra = info.splice(containerOf('Abas').max);
  const iFicha = info.findIndex((b) => b.component === 'FichaTitulo' || b.component === 'FichaJogo');
  const junto = iFicha >= 0 ? sobra.filter((b) => pesoDe(b.component) !== 'largo').slice(0, 2) : [];
  if (junto.length) info[iFicha] = escolherLayout({ component: 'Secao', titulo: '', filhos: [info[iFicha], ...junto] });
  const fora = new Set(sobra.filter((b) => !junto.includes(b)));
  const folhas = leavesOf(info);
  const ficha = folhas.find((b) => b.component === 'FichaTitulo' || b.component === 'FichaJogo');
  const nome = ficha?.nome || folhas.find((b) => b.obra)?.obra || '';
  const apos = folhas.map((b) => b.apos).filter(Number.isInteger);
  const painel = (b) => (isLayout(b.component) ? { ...b, filhos: b.filhos.map(({ apos: _, ...f }) => f) } : b);
  const abas = { component: 'Abas', titulo: nome ? `Sobre ${nome}` : 'Saiba mais', filhos: info.map(painel), ...(apos.length ? { apos: Math.min(...apos) } : {}) };
  const first = Math.min(...folhas.map((b) => blocks.indexOf(b)));
  return blocks.flatMap((b, i) => (i === first ? [abas] : folhas.includes(b) && !fora.has(b) ? [] : [b]));
}

// Orçamento visual (#144): matéria curta pede poucos blocos. 1 bloco a cada 2 parágrafos, entre 2 e MAX_PLANNED.
// Sem texto (reconstrução, testes), vale o máximo.
export const orcamento = (paras) => (paras.length ? Math.min(MAX_PLANNED, Math.max(2, Math.ceil(paras.length / 2))) : MAX_PLANNED);

// Bloco que só repete o texto (#144): metade ou mais dos itens de texto (com 25+ caracteres) estão escritos iguais
// na matéria. Citacao é cópia de propósito (fala entre aspas) e números/tabelas são dado estruturado: ficam.
const TEXTUAIS = new Set(['Destaques', 'Comparacao', 'Personagens', 'Recomendacoes', 'Objetos', 'Sinopse']);
function repeteTexto(b, paras) {
  if (!paras.length || !TEXTUAIS.has(b.component)) return false;
  const texto = paras.join(' ');
  const sinopse = typeof b.texto === 'string' ? b.texto.split(/(?<=[.!?…])\s+/) : [];
  const itens = [...(b.itens || []).map((i) => (typeof i === 'string' ? i : i.descricao || i.motivo || '')), ...(b.esquerda?.itens || []), ...(b.direita?.itens || []), ...sinopse]
    .map((t) => norm(t).replace(/[^\p{L}\p{N} ]/gu, '').trim()).filter((t) => t.length >= 25);
  const limpo = texto.replace(/[^\p{L}\p{N} ]/gu, '');
  return itens.length > 0 && itens.filter((t) => limpo.includes(t)).length * 2 >= itens.length;
}

// Ritmo (#144): um bloco por parágrafo. Na ordem de valor, quem chega depois num parágrafo ocupado desce para o
// próximo livre (até o fim do texto); sem lugar livre, fica onde estava (texto curto demais para espaçar).
/** @param {any[]} planned @param {number} total @returns {any[]} */
function ritmo(planned, total) {
  if (!total) return planned;
  const usados = new Set();
  return planned.map((b) => {
    let at = b.apos;
    while (usados.has(at) && at < total) at++;
    if (usados.has(at)) at = b.apos;
    usados.add(at);
    return at === b.apos ? b : { ...b, apos: at };
  });
}

const rank = (b) => Math.min(...leavesOf([b]).map((f) => valueOf(f.component)));
// Container: só filhos que o nicho usa (recursivo); com menos do mínimo, vira o próprio filho (ou some).
function containerFor(b, allowed) {
  const filhos = (Array.isArray(b.filhos) ? b.filhos : [])
    .map((f) => (CONTAINERS.has(f?.component) ? containerFor(f, allowed) : f))
    .filter((f) => f && (allowed.has(f.component) || CONTAINERS.has(f.component)));
  if (filhos.length >= (containerOf(b.component)?.min ?? 2)) return { ...b, filhos };
  return filhos[0] ? { ...filhos[0], ...(Number.isInteger(b.apos) ? { apos: b.apos } : {}) } : null;
}
// Cabe no plano: limite de blocos, um de cada componente, até 2 por intenção e sem redundância.
// Navegação (Abas) ocupa um lugar só no orçamento visual (um painel aparece por vez); as folhas contam no resto.
const slots = (list) => list.reduce((n, x) => n + (isNav(x.component) ? 1 : leavesOf([x]).length), 0);
function fitsPlan(b, kept, max = MAX_PLANNED) {
  const mine = leavesOf([b]);
  const have = leavesOf(kept);
  if (slots(kept) + slots([b]) > max) return false;
  if (mine.some((m) => have.some((k) => k.component === m.component))) return false;
  const intents = (list) => list.flatMap((x) => intentsOf(x.component));
  const used = intents(have);
  if (intents(mine).some((i) => used.filter((u) => u === i).length >= MAX_PER_INTENT)) return false;
  return !redundant(b, kept);
}

// Nichos com blocos (feature flag). Padrão: todos; A2UI_NICHES restringe.
export const visualNiches = (env = process.env.A2UI_NICHES) =>
  (env ?? NICHES.join(',')).split(',').map((s) => s.trim()).filter((n) => Object.hasOwn(NICHE_COMPONENTS, n));
