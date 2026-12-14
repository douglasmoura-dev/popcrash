// Grafos, hierarquias e competições (#204). Funções puras, sem IA: o código decide a forma (árvore, rede, árvore de
// habilidades), o estado de cada confronto de um chaveamento e a ordem de um draft. Tudo roda na geração (fill-news)
// ou no render SSR (layout do SVG); nada por visita além da ilha de interação.

// Entradas defensivas: listas que não são array viram vazias e são cortadas (nenhuma função recebe estrutura sem limite).
const MAX_LISTA = 64;
const lista = (v) => (Array.isArray(v) ? v.slice(0, MAX_LISTA) : []);
const ligacao = (k) => k && typeof k.de === 'string' && typeof k.para === 'string';
const norm = (s = '') => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = (n) => new RegExp(`(?<![\\p{L}\\p{N}])${esc(norm(n).trim())}(?![\\p{L}\\p{N}])`, 'u');
const posOf = (t, n) => { const m = word(n).exec(t); return m ? m.index : -1; };
/** O nome aparece (palavra inteira) na frase? */
export const temNome = (frase, n) => posOf(norm(frase), n) >= 0;
// Outro participante entre as posições i e j: a frase fala de outro confronto ali.
const outroEntre = (t, outros, i, j) => outros.some((o) => { const p = posOf(t.slice(i, j), o); return p >= 0; });

// ---------- Relações tipadas (Diagrama "rede") ----------
// O tipo só fica se a frase da fonte que liga os dois nós tem uma pista dele. Lista fechada; rótulo no site.
export const RELACOES = {
  parente: { rotulo: 'parentesco', re: /\b(filh[oa]s?|irm[aã]o?s?|pai|mae|primo|prima|ti[oa]|avo|neto|neta|casad[oa]|espos[oa]|marido|mulher de|parente)\b/ },
  aliado: { rotulo: 'aliança', re: /\b(alia(d[oa]s?|nca|ram|ou)|parceir[oa]s?|parceria|junt[oa]s?|ajud\w*|apoi\w*|mesmo time|mesma equipe|uniu|unem|uniram)\b/ },
  rival: { rotulo: 'rivalidade', re: /\b(riva(l|is)\w*|inimig\w*|enfrent\w*|contra|disput\w*|traiu|traicao|derrot\w*|persegue|combate)\b/ },
  pertence: { rotulo: 'controle', re: /\b(compr(ou|a|ada|ado)|adquir\w*|aquisicao|dono|dona|pertence\w*|subsidiaria|controla\w*|divisao d[ae]|selo d[ae]|estudio d[ae]|parte d[ae])\b/ },
  depende: { rotulo: 'dependência', re: /\b(depend\w*|requer\w*|exige\w*|precis\w*|desbloque\w*|libera\w*|antes de)\b/ },
};
export const RELACAO_TIPOS = Object.keys(RELACOES);
/** Tipo pedido, confirmado pela frase (texto normalizado) que liga os dois nós; senão, sem tipo. */
export const tipoRelacao = (tipo, frase) => (RELACOES[tipo] && RELACOES[tipo].re.test(norm(frase)) ? tipo : '');

// ---------- Forma do diagrama ----------
// Árvore: cada nó com no máximo 1 pai e sem ciclo. Quem decide é o código, a partir das conexões validadas.
export function ehArvore(ids, conexoes) {
  ids = lista(ids);
  const pais = new Map();
  for (const k of lista(conexoes).filter(ligacao)) {
    if (pais.has(k.para)) return false;
    pais.set(k.para, k.de);
  }
  for (const id of ids) {
    const seen = new Set();
    let x = id;
    while (pais.has(x)) { if (seen.has(x)) return false; seen.add(x); x = pais.get(x); }
  }
  return ids.some((id) => !pais.has(id));
}

/** Árvore aninhada para o render (raízes na ordem dos nós). */
// Profundidade limitada e cada nó visitado uma vez: dado gravado malformado (ciclo, nó repetido) não trava o SSR.
const MAX_PROF = 12;
export function arvore(nos, conexoes) {
  nos = lista(nos).filter((n) => n && typeof n.id === 'string');
  const filhos = new Map(nos.map((n) => [n.id, []]));
  const temPai = new Set();
  for (const k of lista(conexoes).filter(ligacao)) { filhos.get(k.de)?.push(k); temPai.add(k.para); }
  const byId = new Map(nos.map((n) => [n.id, n]));
  const vistos = new Set();
  const monta = (id, rotulo, d) => {
    vistos.add(id);
    const prox = d >= MAX_PROF ? [] : (filhos.get(id) || []).filter((k) => byId.has(k.para) && !vistos.has(k.para));
    return { no: byId.get(id), rotulo, filhos: prox.map((k) => monta(k.para, k.rotulo, d + 1)) };
  };
  return nos.filter((n) => !temPai.has(n.id)).map((n) => monta(n.id, '', 0));
}

/** Pré-requisitos de cada habilidade (quem aponta para ela). */
export const requisitos = (conexoes) => lista(conexoes).filter(ligacao).reduce((m, k) => m.set(k.para, [...(m.get(k.para) || []), k.de]), new Map());

/**
 * Build válida: marca/desmarca respeitando dependências. Marcar exige todos os requisitos marcados; desmarcar tira
 * em cascata quem depende. Devolve o novo conjunto (ids).
 */
export function alternaHabilidade(marcadas, id, conexoes) {
  conexoes = lista(conexoes).filter(ligacao);
  const req = requisitos(conexoes);
  const set = new Set(marcadas);
  if (set.has(id)) {
    const tira = [id];
    while (tira.length) {
      const x = tira.pop();
      if (!set.delete(x)) continue;
      for (const k of conexoes) if (k.de === x && set.has(k.para)) tira.push(k.para);
    }
    return set;
  }
  if ((req.get(id) || []).every((r) => set.has(r))) set.add(id);
  return set;
}
export const custoNum = (c) => { const m = String(c ?? '').match(/\d+(?:[.,]\d+)?/); return m ? Number(m[0].replace(',', '.')) : NaN; };

// ---------- Layout do SVG (rede) ----------
// Elipse determinística: mesmos nós, mesmas posições (SSR e cliente iguais, sem CLS). rx/ry dão a folga para o rótulo
// do nó não sair do quadro (paisagem no desktop, retrato no celular). Coordenadas arredondadas.
export function layoutCircular(ids, { w = 640, h = 360, rx = w / 2 - 80, ry = h / 2 - 40 } = {}) {
  const n = ids.length;
  return Object.fromEntries(ids.map((id, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, n);
    return [id, { x: Math.round(w / 2 + rx * Math.cos(a)), y: Math.round(h / 2 - 12 + ry * Math.sin(a)) }];
  }));
}

// ---------- Chaveamento (TournamentBracket) ----------
// Quem venceu sai da frase: "A venceu/eliminou/bateu B" (A antes da pista, B depois) ou "B perdeu para / foi
// eliminado pelo A". Sem uma dessas, o confronto fica sem vencedor (agendado ou a definir).
const VENCE = /\b(venceu|vence|vencem|derrotou|derrota|eliminou|elimina|bateu|bate|superou|supera|despachou|goleou|atropelou|passou p(or|el[oa])|ganhou d[eoa]|ganhou por|levou a melhor sobre)\b/g;
const PERDE = /\b(perdeu para|perde para|foi eliminad[oa] p(or|el[oa])|foi derrotad[oa] p(or|el[oa])|caiu diante d[eoa]|caiu para|foi superad[oa] p(or|el[oa]))\b/g;
export function vencedorNaFrase(frase, a, b, outros = []) {
  const t = norm(frase);
  const pa = posOf(t, a);
  const pb = posOf(t, b);
  if (pa < 0 || pb < 0) return '';
  const fim = (p, n) => p + norm(n).length;
  if (outroEntre(t, outros, Math.min(fim(pa, a), fim(pb, b)), Math.max(pa, pb))) return '';
  for (const m of t.matchAll(VENCE)) {
    if (pa < m.index && pb > m.index) return a;
    if (pb < m.index && pa > m.index) return b;
  }
  for (const m of t.matchAll(PERDE)) {
    if (pa < m.index && pb > m.index) return b;
    if (pb < m.index && pa > m.index) return a;
  }
  return '';
}

// Placar "3 a 1", "3 x 1", "3-1", "3×1" na frase: o primeiro DEPOIS dos dois times (numa frase com dois confrontos,
// cada um fica com o seu). Placar antes dos nomes é ambíguo: fica de fora. Devolve [n1, n2] na ordem da frase.
const PLACAR = /(?<![\d.,])(\d{1,3})\s*(?:a|x|×|-|–)\s*(\d{1,3})(?!\d|[.,]\d|\s*(?:mil|%))/g;
export function placarNaFrase(frase, a, b, outros = []) {
  const t = norm(frase);
  const pa = posOf(t, a);
  const pb = posOf(t, b);
  if (pa < 0 || pb < 0) return null;
  const depois = Math.max(pa + norm(a).length, pb + norm(b).length);
  const m = [...t.matchAll(PLACAR)].find((x) => x.index >= depois);
  return m && !outroEntre(t, outros, depois, m.index) ? [Number(m[1]), Number(m[2])] : null;
}
/** Placar orientado: com vencedor, o maior número fica do lado dele; empate fica como está; sem vencedor, nada. */
export function placarOrientado(nums, vencedorEhA) {
  if (!nums) return '';
  const [x, y] = nums;
  if (x === y) return `${x} × ${y}`;
  if (vencedorEhA === null) return '';
  const [hi, lo] = x > y ? [x, y] : [y, x];
  return vencedorEhA ? `${hi} × ${lo}` : `${lo} × ${hi}`;
}

/** Estado do confronto, calculado pelo código. */
export const estadoPartida = (p) => (p.vencedor ? 'encerrada' : p.data ? 'agendada' : 'a definir');

/**
 * Regras do chaveamento entre fases: quem perdeu numa fase não joga a seguinte; time não joga 2x na mesma fase.
 * Confronto que quebra a regra cai. Campeão = vencedor da última fase quando ela tem 1 confronto.
 */
export function regrasChave(fases) {
  const eliminados = new Set();
  const out = [];
  for (const f of lista(fases).filter((x) => x && Array.isArray(x.partidas))) {
    const naFase = new Set();
    const partidas = f.partidas.filter((p) => {
      const ka = norm(p.a);
      const kb = norm(p.b);
      if (eliminados.has(ka) || eliminados.has(kb) || naFase.has(ka) || naFase.has(kb)) return false;
      naFase.add(ka); naFase.add(kb);
      return true;
    });
    for (const p of partidas) if (p.vencedor) eliminados.add(norm(norm(p.vencedor) === norm(p.a) ? p.b : p.a));
    if (partidas.length) out.push({ ...f, partidas });
  }
  const ultima = out.at(-1);
  const campeao = out.length >= 2 && ultima?.partidas.length === 1 && ultima.partidas[0].vencedor ? ultima.partidas[0].vencedor : '';
  return { fases: out, campeao };
}

// Nome da fase pela frase (código, não IA): "na final", "nas semifinais", "nas quartas de final"...
const FASES = [
  ['Oitavas de final', /\boitavas\b/], ['Quartas de final', /\bquartas\b/], ['Semifinal', /\bsemi ?-?fina(l|is)\b/],
  ['Disputa de 3º lugar', /terceiro lugar|3o lugar|3º lugar/], ['Final', /\b(grande )?final\b/],
];
export const ORDEM_FASES = FASES.map(([n]) => n);
export const faseDaFrase = (frase) => FASES.find(([, re]) => re.test(norm(frase)))?.[0] ?? '';

// Times de um confronto na frase: "O A venceu o B", "A eliminou B por 3 a 1". Nome = até 4 palavras com maiúscula
// (ou sigla) colado na pista. Só para o fallback do motor; a validação depois confere tudo de novo contra a fonte.
const NOME = String.raw`((?:[A-Z0-9][\p{L}\p{N}'.&-]*)(?:\s+(?:[A-Z0-9][\p{L}\p{N}'.&-]*|da|de|do|dos|das)){0,3})`;
const VERBO_RAW = String.raw`(venceu|derrotou|eliminou|bateu|superou|despachou|goleou|atropelou)`;
const CONFRONTO = new RegExp(`(?:^|[\\s,(])(?:[oa]s?\\s+)?${NOME}\\s+${VERBO_RAW}\\s+(?:[oa]s?\\s+)?${NOME}`, 'gu');
const frases = (t) => String(t).replace(/(\d)\.(\d)/g, '$1\u0000$2').split(/(?<=[.!?])\s+/).map((s) => s.replace(/\u0000/g, '.'));
const limpaNome = (n) => n.replace(/\s+(da|de|do|dos|das)$/i, '').trim();

/** Fallback do motor (#204): confrontos com vencedor e fase escritos na fonte viram um Chaveamento candidato. */
export function chaveamentoCandidates(source = '') {
  const porFase = new Map();
  for (const f of frases(source)) {
    const fase = faseDaFrase(f);
    if (!fase) continue;
    for (const m of f.matchAll(CONFRONTO)) {
      const a = limpaNome(m[1]);
      const b = limpaNome(m[3]);
      if (!a || !b || norm(a) === norm(b) || /^(Na|No|Nas|Nos|Em|Ja|Depois|Antes|E)$/i.test(a)) continue;
      const lista = porFase.get(fase) || [];
      lista.push({ a, b, vencedor: a });
      porFase.set(fase, lista);
    }
  }
  const fases = ORDEM_FASES.filter((n) => porFase.has(n)).map((nome) => ({ nome, partidas: porFase.get(nome) }));
  const total = fases.reduce((s, f) => s + f.partidas.length, 0);
  return fases.length >= 2 && total >= 3 ? [{ component: 'Chaveamento', titulo: 'Chaveamento', fases }] : [];
}

// ---------- Draft (DraftSimulator) ----------
export const VETO = /\b(ban(iu|ido|ida|idos|idas|imento|s)?|vet(ou|ado|ada|o|os)|proibi\w*)\b/;
/** Ordem do draft: pelo número quando todos têm; senão, pela ordem em que a escolha aparece na fonte. */
export function ordemDraft(picks, source = '') {
  picks = lista(picks);
  const t = norm(source);
  if (picks.every((p) => Number.isInteger(p.numero))) return [...picks].sort((a, b) => a.numero - b.numero);
  const pos = (p) => { const i = posOf(t, p.escolha); return i < 0 ? Infinity : i; };
  return [...picks].sort((a, b) => pos(a) - pos(b));
}
/** Quadro do draft até o passo k (replay): escolhas e vetos por equipe. */
export function quadroDraft(picks, k = Array.isArray(picks) ? picks.length : 0) {
  picks = lista(picks).filter((p) => p && typeof p.equipe === 'string');
  const equipes = [...new Set(picks.map((p) => p.equipe))];
  return equipes.map((e) => ({
    equipe: e,
    escolhas: picks.slice(0, k).filter((p) => p.equipe === e && p.acao !== 'veto').map((p) => p.escolha),
    vetos: picks.slice(0, k).filter((p) => p.equipe === e && p.acao === 'veto').map((p) => p.escolha),
  }));
}
