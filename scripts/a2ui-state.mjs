// Runtime declarativo de estado entre blocos A2UI (#208). Contrato: docs/a2ui-composicao.md, seção 7.
// Um bloco publica uma variável (prop `var`, tipo dado pelo registro em `estado.publica`); outro lê com
// `ligacoes: { <chave>: "<var>" }` (chaves e tipos em `estado.liga`). Nada de JS da IA: só dados validados aqui e
// interpretados por um runtime fixo no cliente (src/components/A2uiEstado.tsx). Sem IA por visita.
// Ligação inválida (variável sem quem publica, tipo errado, opção que não bate, ciclo) cai sozinha; o bloco fica.
// Bloco que só publica (Controle) sem nenhum leitor some.
import { COMPONENTS, CONTAINERS, containerOf } from './a2ui-catalog.mjs';

export const VAR_ID = /^[a-z][a-z0-9_]{0,23}$/;
export const MAX_VARS = 16;
const TIPOS = new Set(['numero', 'opcao', 'texto']);
// Normalização única de opções e rótulos (servidor e cliente usam a mesma).
export const normEstado = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const norm = normEstado;
const regra = (name) => (Object.hasOwn(COMPONENTS, name) ? COMPONENTS[name].estado : undefined);
export const varOk = (v) => typeof v === 'string' && VAR_ID.test(v);

/** O que o bloco publica: { var, tipo, inicial, opcoes? } ou null. Tipo fixo no registro ou lido de uma prop do bloco. */
// Formato estrito: opções só texto (até 6, até 40 caracteres); inicial do tipo certo e, em opção, uma das opções ou ''.
const opcoesOk = (o) => Array.isArray(o) && o.length <= 6 && o.every((x) => typeof x === 'string' && x.length <= 40);
const numeroOk = (v) => typeof v === 'number' && Number.isFinite(v);
function inicialOk(tipo, inicial, opcoes) {
  if (tipo === 'numero') return numeroOk(inicial);
  if (typeof inicial !== 'string') return false;
  return tipo !== 'opcao' || inicial === '' || (opcoes || []).includes(inicial);
}
const tipoDe = (p, b) => (p.tipoDe ? b[p.tipoDe] : p.tipo);
const inicialDe = (p, b, tipo) => (p.inicialDe && b[p.inicialDe] !== undefined ? b[p.inicialDe] : tipo === 'numero' ? 0 : '');

export function publicacao(b) {
  const p = regra(b?.component)?.publica;
  if (!p || !varOk(b.var)) return null;
  const tipo = tipoDe(p, b);
  const opcoes = p.opcoesDe ? b[p.opcoesDe] : undefined;
  if (!TIPOS.has(tipo) || (opcoes !== undefined && !opcoesOk(opcoes))) return null;
  const inicial = inicialDe(p, b, tipo);
  if (!inicialOk(tipo, inicial, opcoes)) return null;
  return { var: b.var, tipo, inicial, ...(opcoes ? { opcoes } : {}) };
}

/** Tipo esperado para a chave de ligação do componente (`$<lista>` = qualquer id dos itens da lista). */
function tipoDaChave(b, chave) {
  const liga = regra(b?.component)?.liga || {};
  if (Object.hasOwn(liga, chave)) return liga[chave];
  for (const [k, t] of Object.entries(liga)) {
    const lista = k.startsWith('$') && Object.hasOwn(b, k.slice(1)) ? b[k.slice(1)] : null;
    if (Array.isArray(lista) && lista.some((x) => x?.id === chave)) return t;
  }
  return '';
}

/** Na validação de um bloco: só `var` e `ligacoes` que o registro permite, com ids no formato certo. */
export function comEstado(out, raw) {
  if (!out) return out;
  const r = regra(out.component);
  if (!r) return out;
  const res = { ...out };
  if (r.publica && varOk(raw?.var)) res.var = raw.var;
  const lig = raw?.ligacoes && typeof raw.ligacoes === 'object' && !Array.isArray(raw.ligacoes) ? raw.ligacoes : null;
  if (r.liga && lig) {
    const ok = Object.entries(lig).filter(([k, v]) => varOk(v) && typeof k === 'string' && k.length <= 24 && tipoDaChave(res, k)).slice(0, 8);
    if (ok.length) res.ligacoes = Object.fromEntries(ok);
  }
  return res;
}

// Checagens específicas: a opção publicada tem que fazer sentido para quem lê (nada inventado entra pelo estado).
const rotulosAbas = (b, rotulo) => (b.filhos || []).map((f) => norm(rotulo(f)));
const CHECAGEM = {
  // Filtro da tabela: todas as opções aparecem numa mesma coluna; a coluna é escolhida pelo código.
  Tabela: (b, chave, pub) => {
    if (chave !== 'filtro') return true;
    const col = (b.colunas || []).findIndex((_, j) => pub.opcoes?.length && pub.opcoes.every((o) => (b.linhas || []).some((l) => norm(l[j]) === norm(o))));
    return col >= 0 ? { filtroColuna: col } : false;
  },
  // Camada do mapa (#208): todas as opções são camadas dos lugares.
  Mapa: (b, chave, pub) => chave !== 'camada' || (pub.opcoes?.length > 0 && pub.opcoes.every((o) => (b.locais || []).some((l) => l.camada && norm(l.camada) === norm(o)))),
  // Aba escolhida por outro bloco: as opções são rótulos das abas.
  Abas: (b, chave, pub, rotulo) => chave !== 'aba' || (pub.opcoes?.length > 0 && pub.opcoes.every((o) => rotulosAbas(b, rotulo).includes(norm(o)))),
  // Entrada do simulador ligada a um número: o valor inicial publicado cabe na faixa da entrada.
  Simulador: (b, chave, pub) => {
    const e = (b.entradas || []).find((x) => x.id === chave);
    return !!e && Number(pub.inicial) >= e.min && Number(pub.inicial) <= e.max;
  },
};

const walk = (blocks, fn) => (Array.isArray(blocks) ? blocks : []).forEach((b) => { if (!b) return; fn(b); if (CONTAINERS.has(b.component)) walk(b.filhos, fn); });

/**
 * Confere as ligações da árvore inteira e devolve a árvore nova. rotulo(painel) = rótulo de aba (para Abas).
 * Ordem: publicadores (1º com o id ganha, até MAX_VARS) > ligações válidas > corta ciclos > some quem só publica sem leitor.
 */
export function ligaEstado(blocks, rotulo = () => '') {
  const pubs = new Map();
  const dono = new Map();
  walk(blocks, (b) => {
    const p = publicacao(b);
    if (p && !pubs.has(p.var) && pubs.size < MAX_VARS) { pubs.set(p.var, p); dono.set(p.var, b); }
  });
  const ligado = new Map(); // bloco -> { ligacoes, extra }
  walk(blocks, (b) => {
    if (!b.ligacoes) return;
    const ligs = {};
    let extra = {};
    for (const [k, v] of Object.entries(b.ligacoes)) {
      const pub = pubs.get(v);
      if (!pub || dono.get(v) === b || pub.tipo !== tipoDaChave(b, k)) continue;
      const ok = CHECAGEM[b.component] ? CHECAGEM[b.component](b, k, pub, rotulo) : true;
      if (!ok) continue;
      ligs[k] = v;
      if (typeof ok === 'object') extra = { ...extra, ...ok };
    }
    if (Object.keys(ligs).length) ligado.set(b, { ligacoes: ligs, extra });
  });
  // Ciclo: um bloco que publica e lê forma arestas var(lida) -> var(publicada). Corta as ligações que fecham ciclo.
  const deps = new Map();
  for (const [b, { ligacoes }] of ligado) {
    const p = publicacao(b);
    if (p && pubs.get(p.var) && dono.get(p.var) === b) deps.set(p.var, Object.values(ligacoes));
  }
  const emCiclo = new Set();
  // Profundidade limitada a MAX_VARS (no máximo 16 variáveis; caminho maior que isso já é ciclo).
  const visita = (v, pilha) => {
    if (pilha.length > MAX_VARS) return;
    if (pilha.includes(v)) { pilha.slice(pilha.indexOf(v)).forEach((x) => emCiclo.add(x)); return; }
    for (const d of deps.get(v) || []) visita(d, [...pilha, v]);
  };
  for (const v of deps.keys()) visita(v, []);
  for (const [b, l] of ligado) {
    const p = publicacao(b);
    if (p && emCiclo.has(p.var)) ligado.delete(b);
    else for (const [k, v] of Object.entries(l.ligacoes)) if (emCiclo.has(v) && p && emCiclo.has(p.var)) delete l.ligacoes[k];
  }
  const lidas = new Set([...ligado.values()].flatMap((l) => Object.values(l.ligacoes)));
  const reconstroi = (list) => list.flatMap((b) => {
    if (!b) return [];
    const { ligacoes, filtroColuna, var: v, ...base } = b;
    const p = publicacao(b);
    const pubValida = p && dono.get(p.var) === b;
    if (regra(b.component)?.soPublica && !(pubValida && lidas.has(p.var))) return [];
    const l = ligado.get(b);
    const novo = { ...base, ...(pubValida ? { var: v } : {}), ...(l ? { ligacoes: l.ligacoes, ...l.extra } : {}) };
    if (!CONTAINERS.has(b.component)) return [novo];
    const filhos = reconstroi(b.filhos || []);
    if (filhos.length >= (containerOf(b.component)?.min ?? 2)) return [{ ...novo, filhos }];
    return filhos[0] ? [{ ...filhos[0], ...(b.apos === undefined ? {} : { apos: b.apos }) }] : [];
  });
  const arvore = reconstroi(Array.isArray(blocks) ? blocks : []);
  // Leitor que sumiu na reconstrução (container desfeito) não segura publicador: segunda passada, se mudou algo.
  const lidasDepois = new Set();
  walk(arvore, (b) => Object.values(b.ligacoes || {}).forEach((v) => lidasDepois.add(v)));
  if ([...lidas].every((v) => lidasDepois.has(v))) return arvore;
  const poda = (list) => list.flatMap((b) => {
    if (regra(b.component)?.soPublica && !lidasDepois.has(b.var)) return [];
    if (!CONTAINERS.has(b.component)) return [b];
    const filhos = poda(b.filhos || []);
    if (filhos.length >= (containerOf(b.component)?.min ?? 2)) return [{ ...b, filhos }];
    return filhos[0] ? [{ ...filhos[0], ...(b.apos === undefined ? {} : { apos: b.apos }) }] : [];
  });
  return poda(arvore);
}

/** Valores iniciais das variáveis publicadas na árvore (SSR e 1º render do cliente usam os mesmos). */
export function estadoInicial(blocks) {
  const out = {};
  walk(blocks, (b) => {
    const p = publicacao(b);
    if (p && !Object.hasOwn(out, p.var)) out[p.var] = p.inicial;
  });
  return out;
}
