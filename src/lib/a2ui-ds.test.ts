import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hrefSeguro } from './href-seguro.ts';

// #200: os blocos A2UI usam os tokens nomeados do DS; cor solta no CSS dos blocos é regressão.
const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../components/a2ui/ui.tsx', import.meta.url), 'utf8');

test('CSS dos blocos A2UI sem cor solta (só tokens, definidos em :root)', () => {
  const regras = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/:root\s*\{[^}]*\}/g, '');
  const soltas = regras.split('}').filter((r) => /\.a2ui/.test(r)).flatMap((r) => r.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi) || []);
  assert.deepEqual(soltas, []);
});

test('todo token usado nos blocos A2UI está definido', () => {
  const definidos = new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((m) => m[1]));
  const usados = new Set([...css.matchAll(/var\((--[a-z0-9-]+)/gi)].map((m) => m[1]));
  assert.deepEqual([...usados].filter((t) => !definidos.has(t)), []);
});

test('primitivas do DS exportadas e com estilo próprio', () => {
  for (const [nome, classe] of [['Badge', 'a2ui-badge'], ['Avatar', 'a2ui-avatar'], ['Chip', 'a2ui-chip'], ['ProgressBar', 'a2ui-bar-track'], ['Rating', ''],
    ['Callout', 'a2ui-callout-destaque'], ['Divider', 'a2ui-divider'], ['Icon', 'a2ui-icon'], ['EmptyState', 'a2ui-vazio'], ['StatCard', 'a2ui-stat'],
    ['LinkCard', 'a2ui-linkcard'], ['Skeleton', 'a2ui-skeleton']]) {
    assert.match(ui, new RegExp(`export function ${nome}\\(`), nome);
    if (classe) assert.match(css, new RegExp(`\\.${classe}\\b`), classe);
  }
});

test('Skeleton respeita prefers-reduced-motion', () => {
  assert.match(css, /prefers-reduced-motion: reduce\)\s*\{\s*\.a2ui-skeleton span \{ animation: none/);
});

test('links das primitivas: só http(s) ou caminho relativo', () => {
  assert.equal(hrefSeguro('https://www.themoviedb.org/person/1'), 'https://www.themoviedb.org/person/1');
  assert.equal(hrefSeguro('/busca?q=x'), '/busca?q=x');
  assert.equal(hrefSeguro('javascript:alert(1)'), undefined);
  assert.equal(hrefSeguro(' JavaScript:alert(1)'), undefined);
  assert.equal(hrefSeguro('data:text/html,x'), undefined);
  assert.equal(hrefSeguro('//evil.com'), undefined);
  assert.equal(hrefSeguro(undefined), undefined);
});
