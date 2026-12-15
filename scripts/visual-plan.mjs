// Plano visual por matéria (Visual First, issue #51). Roda na geração (fill-news), nunca por visita.
// Recebe os blocos que a IA propôs e decide, de forma determinística, quais ficam: só os que o nicho usa,
// sem redundância (mesmos dados em dois blocos), sem excesso, e posicionados perto do parágrafo que fala daquilo.
// A validação de fatos contra a fonte continua em a2ui.mjs (buildSurface).

import { ligaEstado } from './a2ui-state.mjs';
import { tempoPorExtenso } from './evidence.mjs';
import { rotuloPainel } from './a2ui.mjs';
import { NICHES, nicheComponents, valueOf, intentsOf, CONTAINERS, containerOf, isNav, isLayout, leaves as leavesOf, escolherLayout, pesoDe, CARTOES } from './a2ui-catalog.mjs';

// Componentes por nicho, vindos do registro do catálogo (A2UI_NICHES escolhe quais nichos recebem blocos).
export const NICHE_COMPONENTS = Object.fromEntries(NICHES.map((n) => [n, nicheComponents(n)]));
const MAX_PLANNED = 5;
// #197: blocos que sobram do orçamento e vão para o acordeão "Mais detalhes" (fechado, 1 lugar a mais).
const MAX_DETALHES = 4;
// Mesma intenção editorial (ex.: comparar) no máximo 2 vezes: seleção por intenção, não por widget.
const MAX_PER_INTENT = 2;
// Blocos que só complementam (resumo, quiz): não justificam visual sozinhos.
const EXTRA = new Set(['Destaques', 'Quiz', 'Enquete', 'Spoiler']);
// #206: cobertura ao vivo é o assunto da matéria: entra no topo, logo depois do 1º parágrafo.
const TOPO = new Set(['AoVivo']);

const norm = (s = '') => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const nums = (v) => (String(v).match(/\d+(?:[.,]\d+)*/g) || []).map((n) => n.replace(/[.,]/g, ''));

// Nomes que um bloco cita (para achar o parágrafo e detectar redundância).
const nomeDe = (x) => (x && typeof x === 'object' ? x.rotulo || x.nome || x.veiculo || x.metrica || x.de : null);
// #198/#207: listas com nome por item (séries, faixas, pontos, passos, fluxos); Tabela tem o nome na 1ª célula, MapaCalor na própria linha.
const LISTAS = ['itens', 'pessoas', 'series', 'faixas', 'pontos', 'passos', 'fluxos'];
export function blockEntities(b) {
  if (CONTAINERS.has(b.component)) return (b.filhos || []).flatMap(blockEntities);
  const out = [b.nome, b.esquerda?.rotulo, b.direita?.rotulo, b.autor, ...LISTAS.flatMap((k) => (Array.isArray(b[k]) ? b[k].map(nomeDe) : []))];
  for (const l of b.linhas || []) out.push(Array.isArray(l) ? l[0] : l);
  for (const k of b.camadas || []) out.push(k.rotulo, k.figura?.pedido?.entidade);
  out.push(b.figura?.pedido?.entidade, b.universo, b.obra);
  return out.filter((x) => typeof x === 'string' && x.trim());
}
// Números de cada forma de bloco (separados por grupo para a função ficar simples).
const numsDosItens = (b) => (b.itens || []).flatMap((i) => (typeof i === 'object' ? [...nums(i.valor), ...(i.antes === undefined ? [] : [...nums(i.antes), ...nums(i.depois)])] : []));
// Notas e Medidor: a nota (e a de estreia) contam para achar o parágrafo e a repetição entre os dois.
const numsDasNotas = (b) => (b.component === 'Notas' || b.component === 'Medidor' ? (b.itens || []).flatMap((i) => [...nums(i.nota ?? ''), ...nums(i.estreia ?? '')]) : []);
// Barras empilhadas: as partes e o total de cada item (a Tabela de onde veio fica redundante).
const numsEmpilhadas = (b) => (b.component === 'BarrasEmpilhadas' ? (b.itens || []).flatMap((i) => [...(i.valores || []).flatMap(nums), ...nums(i.total ?? '')]) : []);
const numsDasLinhas = (b) => (b.component === 'MapaCalor' ? [] : (b.linhas || []).flatMap((l) => l.slice(1).flatMap(nums)));
// #198/#207: mesmos números em outra forma (Linhas x Tabela, Treemap x Barras) contam como repetição.
const numsDeGraficos = (b) => [
  ...(b.series || []).flatMap((x) => (x.valores || []).flatMap((v) => (v === null ? [] : nums(v)))),
  ...(b.valores || []).flat().flatMap((v) => (v === null ? [] : nums(v))),
  ...(b.faixas || []).flatMap((f) => nums(f.valor)),
  ...(b.pontos || []).flatMap((p) => [...nums(p.valor ?? ''), ...(p.x === undefined ? [] : [...nums(p.x), ...nums(p.y)])]),
];
const numsDeFluxo = (b) => [
  ...(b.passos || []).flatMap((p) => (typeof p.valor === 'number' ? nums(Math.abs(p.valor)) : [])),
  ...(b.inicio ? nums(b.inicio.valor) : []),
  ...(b.fluxos || []).flatMap((f) => nums(f.valor)),
  ...(typeof b.preco === 'number' ? nums(b.preco) : []),
];
const blockNumbers = (b) => (CONTAINERS.has(b.component)
  ? new Set((b.filhos || []).flatMap((f) => [...blockNumbers(f)]))
  : new Set([...numsDosItens(b), ...numsDasNotas(b), ...numsEmpilhadas(b), ...numsDasLinhas(b), ...numsDeGraficos(b), ...numsDeFluxo(b)]));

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

// Gráfico vai depois do parágrafo que cita os números dele (Douglas, 15/12: o duelo de tempo do GTA ia para o 1º
// parágrafo, onde o nome aparece, e a seção "Números oficiais" ficava sem gráfico). Vale o parágrafo com mais números
// do bloco (mínimo 2 distintos); "três dias" conta como 3. Sem isso, a posição segue pelo nome.
const MIN_NUMEROS_PARAGRAFO = 2;
const numsDoParagrafo = (p) => new Set(nums(tempoPorExtenso(p)));
// Medidor: o parágrafo que cita o agregador e a nota (uma nota só já basta, com o nome junto).
const paragrafoDoMedidor = (b, paras) => paras.findIndex((p) => (b.itens || []).some((i) => i.fonte && p.includes(norm(i.fonte)) && numsDoParagrafo(p).has(nums(i.nota ?? '')[0])));
export function paragrafoDosNumeros(b, paras) {
  if (b.component === 'Medidor') return paragrafoDoMedidor(b, paras);
  if (!DADOS.has(b.component)) return -1;
  const alvo = blockNumbers(b);
  if (alvo.size < MIN_NUMEROS_PARAGRAFO) return -1;
  let melhor = -1;
  let max = MIN_NUMEROS_PARAGRAFO - 1;
  paras.forEach((p, k) => {
    const tem = numsDoParagrafo(p);
    const n = [...alvo].filter((x) => tem.has(x)).length;
    if (n > max) { max = n; melhor = k; }
  });
  return melhor;
}

// Posição: o parágrafo onde o primeiro nome do bloco aparece; Destaques vai no fim; sem pista, espalha.
function place(b, paras, i, count) {
  if (TOPO.has(b.component)) return Math.min(1, paras.length);
  if (Number.isInteger(b.apos)) return b.apos;
  if (EXTRA.has(b.component)) return paras.length;
  const dosNumeros = paragrafoDosNumeros(b, paras);
  if (dosNumeros >= 0) return dosNumeros + 1;
  const names = blockEntities(b).map(norm);
  const at = paras.findIndex((p) => names.some((n) => n.length > 2 && p.includes(n)));
  return at >= 0 ? at + 1 : Math.round(((i + 1) * paras.length) / (count + 1));
}

// Números de assuntos diferentes não ficam no mesmo bloco (Douglas, 14/12: o preço do jogo A aparecia depois do
// parágrafo do jogo B). Cada item é do parágrafo que cita o valor; o bloco fica com o grupo maior (empate: o que
// vem antes) e entra logo depois desse parágrafo. Grupo de 1 item vira Numeros "porAssunto" (1 número só).
const numerosDoParagrafo = (valor, paras) => {
  const ns = nums(valor);
  return ns.length ? paras.findIndex((p) => ns.every((n) => (p.replace(/(\d)[.,](?=\d)/g, '$1').match(/\d+/g) || []).includes(n))) : -1;
};
export function porAssunto(b, paras) {
  if (b?.component !== 'Numeros' || !paras.length || !Array.isArray(b.itens)) return b;
  const grupos = new Map();
  for (const it of b.itens) {
    const at = numerosDoParagrafo(it.valor, paras);
    if (at < 0) return b;
    grupos.set(at, [...(grupos.get(at) || []), it]);
  }
  // Um assunto só: a posição dada (IA ou plano) fica; sem posição, vai depois do parágrafo dos números.
  if (grupos.size === 1) return Number.isInteger(b.apos) ? b : { ...b, apos: [...grupos.keys()][0] + 1 };
  const [at, itens] = [...grupos].sort((x, y) => y[1].length - x[1].length || x[0] - y[0])[0];
  return { ...b, itens, apos: at + 1, ...(itens.length < 2 ? { porAssunto: true } : {}) };
}

// Plano: blocos aceitos pelo nicho, por valor, sem redundância nem excesso, com posição definida.
// Matéria de um assunto só (sem dado estruturado) não ganha só Destaques/Quiz/Enquete: visual desnecessário.
// Composição editorial (#144): orçamento visual pelo tamanho do texto, bloco que só repete o texto sai, e ritmo
// (dois blocos nunca no mesmo parágrafo; o de mais valor fica no lugar dele, os outros descem).
/** @param {any[]} blocks @param {{ niche?: string, content?: string }} [opts] @returns {any[]} */
export function planBlocks(blocks, { niche = '', content = '' } = {}) {
  const allowed = new Set(NICHE_COMPONENTS[niche] || []);
  const paras = paragraphs(content);
  // #208: ligações conferidas antes de planejar (Controle da IA com opção inventada sai e o filtro automático entra).
  const candidates = ligaEstado(Array.isArray(blocks) ? blocks : [], rotuloPainel)
    .map((b) => (CONTAINERS.has(b?.component) ? containerFor(b, allowed) : b))
    .filter((b) => b && (allowed.has(b.component) || CONTAINERS.has(b.component)))
    .filter((b) => !repeteTexto(b, paras) || (process.env.A2UI_DEBUG === '1' && console.log(`[a2ui-debug] plano: ${b.component} fora (repete o texto)`), false))
    .map((b) => porAssunto(b, paras))
    .filter(Boolean);
  const ordered = comMidia(emAbasCompeticao(emPainelDados(emAbas(semSubconjunto(medidorNoLugar(candidates)))))).sort((a, b) => rank(a) - rank(b));
  const max = orcamento(paras);
  const kept = [];
  for (const b of ordered) {
    const motivo = foraDoPlano(b, kept, max);
    if (!motivo) kept.push(b);
    else if (process.env.A2UI_DEBUG === '1') console.log(`[a2ui-debug] plano: ${leavesOf([b]).map((f) => f.component).join('+')} fora (${motivo})`);
  }
  // Destaques com impacto por público (#138) já é informação própria, não só complemento.
  if (leavesOf(kept).every((b) => EXTRA.has(b.component) && !b.impactos?.length)) return [];
  // #197: o que não coube no orçamento (e só por isso) vai fechado num Acordeao "Mais detalhes", em vez de sumir.
  const sobras = ordered.filter((b) => !kept.includes(b) && !CONTAINERS.has(b.component) && !EXTRA.has(b.component) && fitsPlan(b, kept, Infinity))
    .filter((b, i, a) => a.findIndex((x) => x.component === b.component) === i).slice(0, MAX_DETALHES);
  if (sobras.length >= 2) kept.push({ component: 'Acordeao', titulo: 'Mais detalhes', filhos: sobras, apos: paras.length || undefined });
  const comControle = filtroAuto(kept);
  const placed = comControle.map((b, i) => narrativa({ ...b, apos: place(b, paras, i, comControle.length) }, paras));
  return ritmo(comporSecoes(placed.map(relayout), paras.length), paras.length);
}

// #196: o motor decide o layout de toda Secao (a da IA também, inclusive dentro de Abas), pelos filhos.
const relayout = (b) => (isLayout(b.component) ? escolherLayout(b) : isNav(b.component) ? { ...b, filhos: b.filhos.map(relayout) } : b);

// #196: composição automática. Blocos soltos que caem no MESMO parágrafo (falam da mesma coisa) viram uma Secao com o
// layout que o código escolhe, em vez de o ritmo (#144) empurrar um deles para baixo: ficha + números = split, gráfico + 2 cartões = bento, cartões = row,
// 2 cartões com imagem = overlay. Não junta 2 largos (pilha não ganha nada), nem resumo/quiz/enquete/mídia.
// Não muda o que foi selecionado (orçamento igual): só o arranjo; a Secao fica no parágrafo do primeiro bloco.
const SOZINHOS = new Set(['Destaques', 'Quiz', 'Enquete', 'Trailer', 'Galeria', 'Ilustracao', 'Simulador', 'TierList', 'AoVivo', 'Spoiler']);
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
// Overlay: 2 cartões e só um deles pediu imagem; a imagem sobe para a Secao (fica atrás dos cartões).
function secaoDoGrupo(filhos) {
  const cartoes = filhos.length === 2 && filhos.every((f) => CARTOES.has(f.component));
  // Só com exatamente 1 imagem: com 2, cada bloco fica com a sua (nenhuma imagem é descartada) e não há overlay.
  const comImagem = filhos.filter((f) => f.imagem);
  const dono = cartoes && comImagem.length === 1 ? comImagem[0] : null;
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

// #206 ScrollNarrative: a Cronologia vira leitura por rolagem (todos os eventos à vista, marcador fixo do capítulo)
// quando a história é longa: 5+ eventos numa matéria de 5+ parágrafos (sem texto: só pelos eventos). Decisão do
// código, igual para todas as matérias; com menos, a Cronologia fica navegável (lista + setas).
export const NARRATIVA_MIN = { eventos: 5, paragrafos: 5 };
function narrativa(b, paras) {
  if (b.component !== 'Cronologia') return CONTAINERS.has(b.component) ? { ...b, filhos: (b.filhos || []).map((f) => (f.component === 'Cronologia' ? semModo(f) : f)) } : b;
  const longa = b.eventos.length >= NARRATIVA_MIN.eventos && (!paras.length || paras.length >= NARRATIVA_MIN.paragrafos);
  return longa ? { ...b, modo: 'narrativa' } : semModo(b);
}
// Dentro de Secao/Abas a Cronologia nunca é narrativa (o marcador fixo não cabe num painel).
const semModo = ({ modo, ...b }) => b;

// Abas de informação (#197): 3 ou mais blocos de referência sobre a mesma obra (sinopse, elenco, onde assistir,
// ficha...) soltos no texto viram um bloco Abas (um painel por bloco, na ordem abaixo), no lugar do primeiro deles.
// Se a IA já mandou Abas, nada muda. Rótulo de cada aba vem do código (ABA_ROTULO).
const ABAS = ['Sinopse', 'FichaTitulo', 'FichaJogo', 'Elenco', 'OndeAssistir', 'Episodios', 'Personagens', 'Requisitos', 'Notas'];
const MIN_ABAS_AUTO = 3;
function emAbas(blocks) {
  if (blocks.some((b) => b.component === 'Abas')) return blocks;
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

// Filtro automático (#208): Tabela com 4+ linhas e uma coluna de categoria (2 a 4 valores, cada um em 2+ linhas)
// ganha um Controle de opção ligado ao filtro, numa Secao em pilha (controle em cima da tabela). As opções são células
// já conferidas na fonte; a coluna é refeita pelo código em ligaEstado. Só um por matéria e só sem Controle da IA.
export const FILTRO_VAR = 'filtro_tabela';
export const CAMADA_VAR = 'camada_mapa';
// Valores de uma lista que servem de filtro: 2 a 4 distintos, todos preenchidos, cada um em `min` itens ou mais.
const categorias = (vals, min) => {
  if (vals.some((x) => !x || x === '—')) return null;
  const conta = new Map(vals.map((v) => [norm(v), vals.filter((x) => norm(x) === norm(v)).length]));
  return conta.size >= 2 && conta.size <= 4 && [...conta.values()].every((n) => n >= min) ? [...new Map(vals.map((v) => [norm(v), v])).values()] : null;
};
// Filtro automático (#208): Tabela com coluna de categoria ou Mapa com camadas ganha um Controle ligado (Secao lista).
const FILTROS = {
  Tabela: (b) => {
    if ((b.linhas || []).length < 4) return null;
    const col = (b.colunas || []).findIndex((_, j) => j > 0 && categorias(b.linhas.map((l) => l[j]), 2));
    return col < 0 ? null : { rotulo: b.colunas[col], v: FILTRO_VAR, opcoes: categorias(b.linhas.map((l) => l[col]), 2), ligacoes: { filtro: FILTRO_VAR } };
  },
  Mapa: (b) => {
    const opcoes = (b.locais || []).length >= 4 ? categorias(b.locais.map((l) => l.camada), 1) : null;
    return opcoes ? { rotulo: 'Mostrar', v: CAMADA_VAR, opcoes, ligacoes: { camada: CAMADA_VAR } } : null;
  },
};
function filtroAuto(kept) {
  if (leavesOf(kept).some((b) => b.component === 'Controle')) return kept;
  let feito = false;
  return kept.map((b) => {
    const f = !feito && FILTROS[b.component]?.(b);
    if (!f) return b;
    feito = true;
    const controle = { component: 'Controle', rotulo: f.rotulo, var: f.v, tipo: 'opcao', opcoes: f.opcoes };
    return { component: 'Secao', titulo: '', layout: 'lista', filhos: [controle, { ...b, ligacoes: f.ligacoes }], ...(Number.isInteger(b.apos) ? { apos: b.apos } : {}) };
  });
}
// Composição de mídia (#199): a imagem e o dado que a explica andam juntos. ComparacaoImagens/Camadas com uma comparação
// em texto (Comparacao, Tabela, Variacao) das mesmas coisas, e ImagemAnotada com Objetos do mesmo universo, viram uma
// Secao em pilha (imagem em cima, dado embaixo), no lugar do primeiro. Só com entidade em comum; o resto fica solto.
const PARES_MIDIA = [
  { midia: ['ComparacaoImagens', 'Camadas'], dado: ['Comparacao', 'Tabela', 'Variacao'] },
  { midia: ['ImagemAnotada'], dado: ['Objetos', 'Personagens'] },
];
const entidadesDe = (b) => new Set(blockEntities(b).map(norm).filter((e) => e.length > 2));
function comMidia(blocks) {
  let out = blocks;
  for (const par of PARES_MIDIA) {
    const m = out.find((b) => par.midia.includes(b.component));
    if (!m) continue;
    const em = entidadesDe(m);
    const d = out.find((b) => par.dado.includes(b.component) && [...entidadesDe(b)].some((e) => [...em].some((x) => x.includes(e) || e.includes(x))));
    if (!d) continue;
    const apos = [m.apos, d.apos].filter(Number.isInteger);
    const secao = { component: 'Secao', titulo: m.titulo, layout: 'lista', filhos: [m, d], ...(apos.length ? { apos: Math.min(...apos) } : {}) };
    const first = Math.min(out.indexOf(m), out.indexOf(d));
    out = out.flatMap((b, i) => (i === first ? [secao] : b === m || b === d ? [] : [b]));
  }
  return out;
}

// Competição (#204): Chaveamento e Draft soltos na mesma matéria viram Abas ("o torneio" e "o jogo"), no lugar do
// primeiro deles: um lugar do orçamento em vez de dois, e o leitor alterna entre o caminho até a final e o draft.
const COMPETICAO = ['Chaveamento', 'Draft'];
function emAbasCompeticao(blocks) {
  if (blocks.some((b) => isNav(b.component))) return blocks;
  const comp = COMPETICAO.map((c) => blocks.find((b) => b.component === c)).filter(Boolean);
  if (comp.length < 2) return blocks;
  const apos = comp.map((b) => b.apos).filter(Number.isInteger);
  const abas = { component: 'Abas', titulo: comp[0].torneio || 'O torneio', filhos: comp, ...(apos.length ? { apos: Math.min(...apos) } : {}) };
  const first = Math.min(...comp.map((b) => blocks.indexOf(b)));
  return blocks.flatMap((b, i) => (i === first ? [abas] : comp.includes(b) ? [] : [b]));
}

// Painel de dados (#198): 3 ou mais gráficos soltos (sem números repetidos entre si) viram um bloco Abas "Os números",
// um gráfico por aba, o mais informativo primeiro (aberto). Ocupa 1 lugar no orçamento: a matéria pode trazer a
// evolução, a divisão e a distribuição sem empilhar gráficos no texto. Só gráficos com rótulo de aba no registro.
const DADOS = new Set(['Barras', 'BarrasEmpilhadas', 'Medidor', 'Serie', 'Variacao', 'Proporcao', 'Linhas', 'Radar', 'MapaCalor', 'Treemap', 'Dispersao', 'Cascata', 'Histograma', 'CustoDetalhado', 'Fluxos']);
// Gráfico cujos números estão todos dentro de outro gráfico com mais números (Serie de 1 linha dentro do MapaCalor,
// Barras dentro do Treemap) sai antes do plano: o maior já mostra tudo, e o menor só repetiria.
function semSubconjunto(blocks) {
  const graf = blocks.filter((b) => DADOS.has(b.component)).map((b) => ({ b, n: blockNumbers(b) }));
  const contido = (a, o) => a.n.size > 0 && a.n.size < o.n.size && [...a.n].every((x) => o.n.has(x));
  return blocks.filter((b) => { const a = graf.find((g) => g.b === b); return !a || !graf.some((o) => o !== a && contido(a, o)); });
}
// Medidor x Notas/Variacao (15/12): a mesma nota não aparece duas vezes. Notas da crítica com a nota do agregador
// já mostra a barra na escala: o Medidor sai. Variacao só da nota (99 para 98) cabe inteira no Medidor com a nota de
// estreia (arco + "Estreou com 99"): a Variacao sai.
const contem = (a, b) => b.size > 0 && [...b].every((x) => a.has(x));
function medidorNoLugar(blocks) {
  const m = blocks.find((b) => b.component === 'Medidor');
  if (!m) return blocks;
  const nm = blockNumbers(m);
  if (blocks.some((b) => b.component === 'Notas' && contem(blockNumbers(b), nm))) return blocks.filter((b) => b !== m);
  return blocks.filter((b) => !(b.component === 'Variacao' && (b.itens || []).length === 1 && contem(nm, blockNumbers(b))))
    .map((b) => (b.component === 'Numeros' ? semNotaDoMedidor(b, m, nm) : b)).filter(Boolean);
}
// Cartão que só repete a nota do Medidor (post 308: "98 nota atual no Metacritic" ao lado do arco) sai do Numeros;
// sobrando 1 cartão, vira número de um assunto só; sem cartão, o bloco sai.
const citaAgregador = (i, m) => (m.itens || []).some((x) => x.fonte && norm(i.rotulo || '').includes(norm(x.fonte)));
function semNotaDoMedidor(b, m, nm) {
  const itens = (b.itens || []).filter((i) => !(citaAgregador(i, m) && contem(nm, new Set(nums(i.valor)))));
  if (itens.length === (b.itens || []).length) return b;
  return itens.length ? { ...b, itens, ...(itens.length < 2 ? { porAssunto: true } : {}) } : null;
}
const MIN_PAINEL = 3;
function emPainelDados(blocks) {
  const sel = [];
  for (const b of blocks.filter((x) => DADOS.has(x.component)).sort((a, b) => rank(a) - rank(b))) {
    if (!sel.some((k) => k.component === b.component) && !redundant(b, sel)) sel.push(b);
  }
  const painel = sel.slice(0, containerOf('Abas')?.max ?? 4);
  if (painel.length < MIN_PAINEL) return blocks;
  const apos = painel.map((b) => b.apos).filter(Number.isInteger);
  const abas = { component: 'Abas', titulo: 'Os números', filhos: painel, ...(apos.length ? { apos: Math.min(...apos) } : {}) };
  const first = Math.min(...painel.map((b) => blocks.indexOf(b)));
  return blocks.flatMap((b, i) => (i === first ? [abas] : painel.includes(b) ? [] : [b]));
}

// Orçamento visual (#144): matéria curta pede poucos blocos. 1 bloco a cada 2 parágrafos, entre 2 e MAX_PLANNED.
// Sem texto (reconstrução, testes), vale o máximo.
// UI First (Douglas, 14/12: "Números oficiais da Take-Two" ficou sem nada desenhado num texto de 6 parágrafos com
// orçamento 3): um bloco por parágrafo, menos o primeiro (a abertura fica só texto), até MAX_PLANNED.
export const orcamento = (paras) => (paras.length ? Math.min(MAX_PLANNED, Math.max(2, paras.length - 1)) : MAX_PLANNED);

// Bloco que só repete o texto (#144): metade ou mais dos itens de texto (com 25+ caracteres) estão escritos iguais
// na matéria. Citacao é cópia de propósito (fala entre aspas) e números/tabelas são dado estruturado: ficam.
const TEXTUAIS = new Set(['Destaques', 'Comparacao', 'Personagens', 'Recomendacoes', 'Objetos', 'Sinopse', 'ImagemAnotada', 'Storyboard', 'Spoiler', 'Perspectivas', 'Glossario']);
function repeteTexto(b, paras) {
  if (!paras.length || !TEXTUAIS.has(b.component)) return false;
  const texto = paras.join(' ');
  const sinopse = typeof b.texto === 'string' ? b.texto.split(/(?<=[.!?…])\s+/) : [];
  const midia = [...(b.component === 'ImagemAnotada' ? b.pontos.map((p) => p.texto) : []), ...(b.quadros || []).map((q) => q.legenda)];
  const itens = [...(b.itens || []).map((i) => (typeof i === 'string' ? i : i.descricao || i.motivo || '')), ...(b.esquerda?.itens || []), ...(b.direita?.itens || []), ...sinopse, ...midia, ...(b.angulos || []).map((a) => a.texto), ...(b.termos || []).map((t) => t.definicao)]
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
// Cartões compactos (números, medidor) ocupam meio lugar: cabem ao lado de um gráfico no mesmo parágrafo (a composição
// junta os dois numa Secao) sem tirar outro bloco do plano (Douglas, 15/12: os cartões da Take-Two saíam por orçamento).
const MEIO_LUGAR = new Set(['Numeros', 'Medidor']);
const lugar = (f) => (MEIO_LUGAR.has(f.component) ? 0.5 : 1);
const slots = (list) => list.reduce((n, x) => n + (isNav(x.component) ? 1 : leavesOf([x]).reduce((k, f) => k + lugar(f), 0)), 0);
function foraDoPlano(b, kept, max = MAX_PLANNED) {
  const mine = leavesOf([b]);
  const have = leavesOf(kept);
  if (slots(kept) + slots([b]) > max) return 'orçamento';
  if (mine.some((m) => have.some((k) => k.component === m.component))) return 'componente repetido';
  const intents = (list) => list.flatMap((x) => intentsOf(x.component));
  const used = intents(have);
  if (intents(mine).some((i) => used.filter((u) => u === i).length >= MAX_PER_INTENT)) return 'intenção repetida';
  return redundant(b, kept) ? 'números repetidos' : '';
}
const fitsPlan = (b, kept, max = MAX_PLANNED) => !foraDoPlano(b, kept, max);

// Nichos com blocos (feature flag). Padrão: todos; A2UI_NICHES restringe.
export const visualNiches = (env = process.env.A2UI_NICHES) =>
  (env ?? NICHES.join(',')).split(',').map((s) => s.trim()).filter((n) => Object.hasOwn(NICHE_COMPONENTS, n));
