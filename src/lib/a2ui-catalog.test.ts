import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COMPONENTS, CONTAINERS, LIMITS, NICHES, PRIMITIVES, INTENTS, nicheComponents, catalogDocument, CATALOG_ID } from '../../scripts/a2ui-catalog.mjs';
import { VALIDATED, buildSurface, surfaceBlocks, splitContent, withSurface, surfaceText, leaves } from '../../scripts/a2ui.mjs';
import { NICHE_COMPONENTS, planBlocks } from '../../scripts/visual-plan.mjs';

const renderers = readFileSync(new URL('../components/A2uiBlocks.tsx', import.meta.url), 'utf8')
  .match(/const CATALOG: [^\n]*= \{([\s\S]*?)\};/)![1].split(',').map((s) => s.trim()).filter(Boolean);

test('registro, validadores e renderizadores andam juntos', () => {
  const names = Object.keys(COMPONENTS).sort();
  assert.deepEqual([...VALIDATED, ...CONTAINERS].sort(), names);
  assert.deepEqual([...renderers].sort(), names);
  for (const [k, c] of Object.entries(COMPONENTS)) {
    assert.ok(PRIMITIVES.includes(c.primitive), `${k} primitivo`);
    assert.ok(c.intents.every((i: string) => INTENTS.includes(i)), `${k} intenção`);
    assert.ok(c.niches.every((n: string) => NICHES.includes(n)), `${k} nicho`);
  }
});

test('nichos vêm do registro, sem componente só de código', () => {
  for (const n of NICHES) {
    assert.deepEqual(NICHE_COMPONENTS[n], nicheComponents(n));
    assert.ok(!NICHE_COMPONENTS[n].includes('Trailer') && !NICHE_COMPONENTS[n].includes('Secao'));
  }
  assert.ok(NICHE_COMPONENTS.games.includes('FichaJogo') && !NICHE_COMPONENTS.filmes.includes('FichaJogo'));
});

test('documento público do catálogo', () => {
  const doc = catalogDocument();
  assert.equal(doc.catalogId, CATALOG_ID);
  assert.equal(doc.limits.maxDepth, 3);
  assert.equal(doc.components.Abas.container.kind, 'navegacao');
  assert.ok(doc.components.Secao && doc.components.Barras.props.itens);
});

const src = 'Hades II chega em 25 de setembro para PC e Switch. O jogo vendeu 1 milhão de cópias e teve 300 mil jogadores simultâneos.';
const ficha = { component: 'FichaJogo', nome: 'Hades II', plataformas: ['PC', 'Switch'], lancamento: '25 de setembro' };
const numeros = { component: 'Numeros', itens: [{ valor: '1 milhão', rotulo: 'cópias' }, { valor: '300 mil', rotulo: 'jogadores simultâneos' }] };
const destaques = { component: 'Destaques', itens: ['Sai para PC e Switch', 'Vendas fortes'] };

test('Secao compõe blocos lado a lado e volta igual da leitura', () => {
  const s = buildSurface([{ component: 'Secao', titulo: 'Ficha e números', filhos: [ficha, numeros], apos: 1 }, destaques], src)!;
  const comps = s.createSurface.components;
  assert.deepEqual(comps[0].children, ['b1', 'b4']);
  assert.deepEqual(comps.find((c: any) => c.id === 'b1').children, ['b2', 'b3']);
  const back = splitContent(withSurface('<p>x</p>', s)).blocks;
  assert.equal(back[0].component, 'Secao');
  assert.equal(back[0].apos, 1);
  assert.deepEqual(back[0].filhos.map((f: any) => f.component), ['FichaJogo', 'Numeros']);
  assert.deepEqual(leaves(back).map((b: any) => b.component), ['FichaJogo', 'Numeros', 'Destaques']);
  assert.match(surfaceText(s), /Hades II/);
});

test('Secao: um nível só, 1 filho vira o próprio bloco, filho inventado cai', () => {
  const nested = buildSurface([{ component: 'Secao', filhos: [{ component: 'Secao', filhos: [ficha, numeros] }, destaques] }], src)!;
  assert.deepEqual(surfaceBlocks(nested).map((b: any) => b.component), ['Destaques']);
  const fake = { component: 'Numeros', itens: [{ valor: '9 milhões', rotulo: 'x' }, { valor: '7 mil', rotulo: 'y' }] };
  const one = buildSurface([{ component: 'Secao', filhos: [ficha, fake], apos: 2 }], src)!;
  const b = surfaceBlocks(one);
  assert.equal(b.length, 1);
  assert.equal(b[0].component, 'FichaJogo');
  assert.equal(b[0].apos, 2);
});

test('superfície gravada com Secao aninhada ou ciclo não renderiza o aninhado', () => {
  const surface = { version: '1.0', createSurface: { surfaceId: 'materia', catalogId: CATALOG_ID, components: [
    { id: 'root', component: 'Column', children: ['s1'] },
    { id: 's1', component: 'Secao', children: ['s1', 'd'] },
    { id: 'd', ...destaques },
  ] } };
  assert.deepEqual(surfaceBlocks(surface).map((b: any) => b.component), ['Destaques']);
});

test('orçamento: limite de blocos e de itens', () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ component: 'Destaques', itens: [`a${i}`, `b${i}`] }));
  assert.equal(surfaceBlocks(buildSurface(many)!).length, 1);
  const big = (component: string) => ({ component, itens: Array.from({ length: 5 }, (_, i) => `item ${component} ${i}`) });
  const s = buildSurface([big('Destaques')]);
  assert.ok(surfaceBlocks(s).length <= LIMITS.maxBlocks);
});

test('plano escolhe por intenção: no máximo 2 blocos de comparar', () => {
  const barras = { component: 'Barras', itens: [{ rotulo: 'A', valor: 1 }, { rotulo: 'B', valor: 2 }] };
  const tabela = { component: 'Tabela', colunas: ['x', 'y'], linhas: [['C', 'z'], ['D', 'w']] };
  const comp = { component: 'Comparacao', esquerda: { rotulo: 'E', itens: ['e'] }, direita: { rotulo: 'F', itens: ['f'] } };
  const plan = planBlocks([barras, tabela, comp], { niche: 'games' });
  assert.deepEqual(plan.map((b: any) => b.component), ['Barras', 'Tabela']);
});

test('plano mantém Secao com filhos do nicho e desfaz a que perde filhos', () => {
  const plan = planBlocks([{ component: 'Secao', filhos: [ficha, numeros] }], { niche: 'games' });
  assert.equal(plan[0].component, 'Secao');
  const filmes = planBlocks([{ component: 'Secao', filhos: [ficha, numeros] }], { niche: 'filmes' });
  assert.deepEqual(filmes.map((b: any) => b.component), ['Numeros']);
});
