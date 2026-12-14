import { Fragment, type ReactNode } from 'react';
import { parseFormula } from '../../scripts/formula.mjs';

// Fórmula declarativa (formula.mjs) em MathML (#203, MathRenderer): nativo no navegador, no HTML do servidor, sem lib e
// sem JS. Sem MathML (leitor antigo), o texto alternativo diz a mesma conta. Usado por Formula e Simulador.
type Ast = { n?: number; id?: string; op?: string; a?: Ast; b?: Ast };
const num = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
const PREC: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 3, neg: 4 };
const OP: Record<string, string> = { '+': '+', '-': '−', '*': '×' };

function no(ast: Ast, valores: Record<string, number> | null, pai = 0): ReactNode {
  if (ast.n !== undefined) return <mn>{num(ast.n)}</mn>;
  if (ast.id) return valores ? <mn>{num(valores[ast.id])}</mn> : <mi>{ast.id}</mi>;
  const p = PREC[ast.op || ''] ?? 0;
  let corpo: ReactNode;
  if (ast.op === 'neg') corpo = <mrow><mo>−</mo>{no(ast.a!, valores, p)}</mrow>;
  else if (ast.op === '/') corpo = <mfrac>{no(ast.a!, valores)}{no(ast.b!, valores)}</mfrac>;
  else corpo = <mrow>{no(ast.a!, valores, p)}<mo>{OP[ast.op!]}</mo>{no(ast.b!, valores, p + (ast.op === '-' ? 1 : 0))}</mrow>;
  return p < pai && ast.op !== '/' ? <mrow><mo>(</mo>{corpo}<mo>)</mo></mrow> : corpo;
}

function texto(ast: Ast, valores: Record<string, number> | null): string {
  if (ast.n !== undefined) return num(ast.n);
  if (ast.id) return valores ? num(valores[ast.id]) : ast.id;
  if (ast.op === 'neg') return `−${texto(ast.a!, valores)}`;
  const op = ast.op === '/' ? '÷' : OP[ast.op!];
  return `(${texto(ast.a!, valores)} ${op} ${texto(ast.b!, valores)})`;
}

/** A conta em MathML: forma simbólica e, com valores, a substituição e o resultado. */
export function FormulaMath({ expressao, ids, valores, resultado }: { expressao: string; ids: string[]; valores?: Record<string, number>; resultado?: string }) {
  const ast = parseFormula(expressao, ids) as Ast | null;
  if (!ast) return null;
  const alt = `${texto(ast, null)}${valores ? ` = ${texto(ast, valores)}` : ''}${resultado ? ` = ${resultado}` : ''}`;
  return (
    <div className="a2ui-math">
      <math display="block" aria-label={alt}>
        <mrow>
          {no(ast, null)}
          {valores && <Fragment><mo>=</mo>{no(ast, valores)}</Fragment>}
          {resultado && <Fragment><mo>=</mo><mn>{resultado}</mn></Fragment>}
        </mrow>
      </math>
    </div>
  );
}
