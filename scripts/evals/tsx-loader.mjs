// Loader do Node para os evals que renderizam componentes do site (TSX) sem o Next: transpila .ts/.tsx com o
// TypeScript do projeto, resolve "@/..." para src/ e import sem extensão. Só para scripts de eval, nunca no site.
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const SRC = new URL('../../src/', import.meta.url);
const EXT = ['', '.ts', '.tsx', '.mjs', '.js', '/index.ts', '/index.tsx'];

export async function resolve(spec, ctx, next) {
  const base = spec.startsWith('@/') ? new URL(spec.slice(2), SRC).href : (spec.startsWith('.') && ctx.parentURL ? new URL(spec, ctx.parentURL).href : null);
  if (base) {
    for (const e of EXT) {
      const u = base + e;
      if (existsSync(fileURLToPath(u)) && !fileURLToPath(u).endsWith('/')) return { url: u, shortCircuit: true };
    }
  }
  return next(spec, ctx);
}

export async function load(url, ctx, next) {
  if (!/\.tsx?$/.test(url)) return next(url, ctx);
  const code = await readFile(fileURLToPath(url), 'utf8');
  const out = ts.transpileModule(code, {
    fileName: fileURLToPath(url),
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true, verbatimModuleSyntax: false },
  });
  return { format: 'module', source: out.outputText, shortCircuit: true };
}

export const register = () => import('node:module').then((m) => m.register(pathToFileURL(fileURLToPath(import.meta.url))));
