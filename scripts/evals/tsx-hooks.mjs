// Hooks de módulo para os evals rodarem os componentes .tsx do site no Node, sem build do Next:
// .ts/.tsx transpilados pelo TypeScript do projeto (JSX automático) e "@/..." resolvido para src/.
// Uso: import { register } from 'node:module'; register('./tsx-hooks.mjs', import.meta.url);
import ts from 'typescript';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SRC = new URL('../../src/', import.meta.url);
const EXT = ['', '.tsx', '.ts', '.mjs', '/index.tsx', '/index.ts'];

export async function resolve(spec, ctx, next) {
  let base = null;
  if (spec.startsWith('@/')) base = new URL(spec.slice(2), SRC);
  else if ((spec.startsWith('./') || spec.startsWith('../')) && ctx.parentURL?.startsWith('file:')) base = new URL(spec, ctx.parentURL);
  if (base) {
    const hit = EXT.map((e) => `${fileURLToPath(base)}${e}`).find((p) => existsSync(p) && !p.endsWith('/'));
    if (hit && /\.(tsx?|mjs|js)$/.test(hit)) return { url: pathToFileURL(hit).href, shortCircuit: true };
  }
  // Subcaminho de pacote CommonJS sem "exports" (next/link): tenta com .js.
  try { return await next(spec, ctx); } catch (e) {
    if (e?.code === 'ERR_MODULE_NOT_FOUND' && /^[a-z@][^:]*\/[^.]+$/.test(spec)) return next(`${spec}.js`, ctx);
    throw e;
  }
}

export async function load(url, ctx, next) {
  if (!/\.tsx?$/.test(url)) return next(url, ctx);
  const src = await readFile(new URL(url), 'utf8');
  const out = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }, fileName: fileURLToPath(url) });
  return { format: 'module', source: out.outputText, shortCircuit: true };
}
