// Fórmulas declarativas dos simuladores (#141, InteractiveCalculator). Só números, identificadores conhecidos,
// + - * / e parênteses: nada de JS arbitrário (sem eval/Function). Parse na geração e na leitura; a conta roda
// igual no servidor (valores padrão) e no navegador (valores do leitor). Sem LLM por visita.

const MAX_LEN = 160;
const MAX_DEPTH = 12;
const TOKEN = /\s*(?:(\d+(?:\.\d+)?)|([a-z][a-z0-9_]{0,23})|([-+*/()]))/y;

function tokens(expr) {
  const out = [];
  TOKEN.lastIndex = 0;
  const s = String(expr);
  while (TOKEN.lastIndex < s.length) {
    const at = TOKEN.lastIndex;
    const m = TOKEN.exec(s);
    if (!m) return s.slice(at).trim() ? null : out;
    out.push(m[1] ? { n: Number(m[1]) } : m[2] ? { id: m[2] } : { op: m[3] });
  }
  return out;
}

/**
 * Árvore da fórmula, ou null se tiver qualquer coisa fora da gramática ou identificador desconhecido.
 * expr := term (('+'|'-') term)* ; term := factor (('*'|'/') factor)* ; factor := num | id | '(' expr ')' | '-' factor
 */
export function parseFormula(expr, ids) {
  if (typeof expr !== 'string' || !expr.trim() || expr.length > MAX_LEN) return null;
  const toks = tokens(expr);
  if (!toks) return null;
  const known = new Set(ids);
  let i = 0;
  const peek = () => toks[i];
  function factor(d) {
    if (d > MAX_DEPTH) throw new Error('fundo');
    const t = toks[i++];
    if (!t) throw new Error('fim');
    if ('n' in t) return { n: t.n };
    if ('id' in t) { if (!known.has(t.id)) throw new Error('id'); return { id: t.id }; }
    if (t.op === '-') return { op: 'neg', a: factor(d + 1) };
    if (t.op === '(') { const e = expr_(d + 1); if (toks[i++]?.op !== ')') throw new Error(')'); return e; }
    throw new Error('op');
  }
  function term(d) {
    let a = factor(d);
    while (peek()?.op === '*' || peek()?.op === '/') { const op = toks[i++].op; a = { op, a, b: factor(d) }; }
    return a;
  }
  function expr_(d) {
    let a = term(d);
    while (peek()?.op === '+' || peek()?.op === '-') { const op = toks[i++].op; a = { op, a, b: term(d) }; }
    return a;
  }
  try {
    const ast = expr_(0);
    return i === toks.length ? ast : null;
  } catch {
    return null;
  }
}

/** Identificadores usados pela fórmula. */
export function idsOf(ast, out = new Set()) {
  if (!ast) return out;
  if (ast.id) out.add(ast.id);
  idsOf(ast.a, out);
  idsOf(ast.b, out);
  return out;
}

/** Valor da fórmula com os valores dados; divisão por zero ou resultado não finito -> null. */
export function evalFormula(ast, env) {
  const v = (n) => {
    if ('n' in n) return n.n;
    if (n.id) return Number(env[n.id]);
    const a = v(n.a);
    if (n.op === 'neg') return -a;
    const b = v(n.b);
    if (n.op === '/') return b === 0 ? NaN : a / b;
    return n.op === '+' ? a + b : n.op === '-' ? a - b : a * b;
  };
  const r = v(ast);
  return Number.isFinite(r) ? r : null;
}
