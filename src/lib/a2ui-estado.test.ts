import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, surfaceBlocks, splitContent, withSurface } from '../../scripts/a2ui.mjs';
import { estadoInicial, ligaEstado } from '../../scripts/a2ui-state.mjs';

const src = 'O Switch 2, da Nintendo, custa R$ 4.499. O Switch Lite, da Nintendo, custa R$ 1.499. O PS5 Pro, da Sony, custa R$ 6.999. O PS5 Slim, da Sony, custa R$ 3.999. A API custa US$ 3 por milhão de tokens.';
const tabela = { component: 'Tabela', titulo: 'Preços', colunas: ['Console', 'Fabricante', 'Preço'], linhas: [['Switch 2', 'Nintendo', 'R$ 4.499'], ['Switch Lite', 'Nintendo', 'R$ 1.499'], ['PS5 Pro', 'Sony', 'R$ 6.999'], ['PS5 Slim', 'Sony', 'R$ 3.999']] };
const ctlPais = { component: 'Controle', rotulo: 'Fabricante', var: 'pais', tipo: 'opcao', opcoes: ['Nintendo', 'Sony'] };
const sim = { component: 'Simulador', titulo: 'Custo', constantes: [{ id: 'preco', rotulo: 'preço por milhão', valor: 3, unidade: 'US$' }], entradas: [{ id: 'milhoes', rotulo: 'milhões', padrao: 10, min: 0, max: 100 }], formula: 'milhoes * preco', resultado: { rotulo: 'Custo' } };
const ctlNum = { component: 'Controle', rotulo: 'Milhões de tokens', var: 'mi', tipo: 'numero', inicial: 20, min: 0, max: 100 };
const roundTrip = (s: unknown) => splitContent(withSurface('<p>x</p>', s)).blocks;

test('#208 Controle de opção filtra a Tabela: coluna escolhida pelo código, ida e volta igual', () => {
  const s = buildSurface([ctlPais, { ...tabela, ligacoes: { filtro: 'pais' } }], src);
  const blocks = roundTrip(s);
  const t = blocks.find((b: { component: string }) => b.component === 'Tabela');
  assert.deepEqual(t.ligacoes, { filtro: 'pais' });
  assert.equal(t.filtroColuna, 1);
  assert.deepEqual(blocks, surfaceBlocks(s));
  assert.deepEqual(estadoInicial(blocks), { pais: '' });
});

test('#208 opção que não está na tabela derruba a ligação e o Controle órfão some', () => {
  const s = buildSurface([{ ...ctlPais, opcoes: ['Nintendo', 'Microsoft'] }, { ...tabela, ligacoes: { filtro: 'pais' } }], src)!;
  const blocks = surfaceBlocks(s);
  assert.deepEqual(blocks.map((b: { component: string }) => b.component), ['Tabela']);
  assert.equal(blocks[0].ligacoes, undefined);
});

test('#208 Controle numérico liga na entrada do Simulador; tipo errado e var inexistente caem', () => {
  const ok = surfaceBlocks(buildSurface([ctlNum, { ...sim, ligacoes: { milhoes: 'mi' } }], src));
  assert.deepEqual(ok.find((b: { component: string }) => b.component === 'Simulador').ligacoes, { milhoes: 'mi' });
  const tipo = surfaceBlocks(buildSurface([ctlPais, { ...sim, ligacoes: { milhoes: 'pais' } }], src));
  assert.ok(!tipo.some((b: { component: string }) => b.component === 'Controle'));
  const nada = surfaceBlocks(buildSurface([{ ...sim, ligacoes: { milhoes: 'xx', outra: 'mi' } }], src));
  assert.equal(nada[0].ligacoes, undefined);
});

test('#208 número fora da faixa da entrada não liga', () => {
  const b = surfaceBlocks(buildSurface([{ ...ctlNum, inicial: 500, max: 1000 }, { ...sim, ligacoes: { milhoes: 'mi' } }], src));
  assert.deepEqual(b.map((x: { component: string }) => x.component), ['Simulador']);
});

test('#208 Controle escolhe a aba pelas opções = rótulos das abas', () => {
  const fonte = 'A trama acompanha Paul Atreides anos depois da guerra santa, agora imperador do universo conhecido. O filme tem Timothée Chalamet e Zendaya. Estreia na HBO Max.';
  const abas = { component: 'Abas', filhos: [
    { component: 'Sinopse', texto: 'Anos depois da guerra santa, Paul Atreides governa o universo conhecido como imperador.' },
    { component: 'Elenco', pessoas: [{ nome: 'Timothée Chalamet' }, { nome: 'Zendaya' }] },
  ], ligacoes: { aba: 'aba' } };
  const ctl = { component: 'Controle', rotulo: 'Ver', var: 'aba', tipo: 'opcao', opcoes: ['Sinopse', 'Elenco'], inicial: 'Elenco' };
  const b = surfaceBlocks(buildSurface([ctl, abas], fonte));
  assert.deepEqual(b.find((x: { component: string }) => x.component === 'Abas').ligacoes, { aba: 'aba' });
  const ruim = surfaceBlocks(buildSurface([{ ...ctl, opcoes: ['Sinopse', 'Trailer'] }, abas], fonte));
  assert.ok(!ruim.some((x: { component: string }) => x.component === 'Controle'));
});

test('#208 var repetida: só o primeiro publica; ligação sem leitor some; id fora do formato cai', () => {
  const tree = ligaEstado([
    { component: 'Controle', rotulo: 'a', var: 'x', tipo: 'numero', inicial: 1, min: 0, max: 10 },
    { component: 'Controle', rotulo: 'b', var: 'x', tipo: 'numero', inicial: 2, min: 0, max: 10 },
    { component: 'Simulador', entradas: [{ id: 'e', min: 0, max: 10 }], ligacoes: { e: 'x' } },
  ]);
  assert.deepEqual(tree.map((b: { rotulo?: string; component: string }) => b.rotulo || b.component), ['a', 'Simulador']);
  assert.equal(buildSurface([{ ...ctlNum, var: 'Mi-1' }, { ...sim, ligacoes: { milhoes: 'Mi-1' } }], src)!.createSurface.components.some((c: { component: string }) => c.component === 'Controle'), false);
});

test('#208 superfície forjada: ligacoes com chave desconhecida ou valor não-id são ignoradas na leitura', () => {
  const surface = { version: '1.0', createSurface: { surfaceId: 'materia', catalogId: 'https://popcrash.com.br/a2ui/catalog/v2', components: [
    { id: 'root', component: 'Column', children: ['c', 't'] },
    { id: 'c', ...ctlPais },
    { id: 't', ...tabela, ligacoes: { filtro: 'pais', onclick: 'alert(1)', x: '__proto__' } },
  ] } };
  const t = surfaceBlocks(surface).find((b: { component: string }) => b.component === 'Tabela');
  assert.deepEqual(t.ligacoes, { filtro: 'pais' });
});

test('#208 motor: Tabela com coluna de categoria ganha filtro sozinho (Secao com Controle + Tabela)', async () => {
  const { planBlocks } = await import('../../scripts/visual-plan.mjs');
  const { validBlocks } = await import('../../scripts/a2ui.mjs');
  const plan = planBlocks(validBlocks([tabela], src), { niche: 'games' });
  const s = surfaceBlocks(buildSurface(plan, src));
  assert.equal(s[0].component, 'Secao');
  assert.deepEqual(s[0].filhos.map((f: { component: string }) => f.component), ['Controle', 'Tabela']);
  assert.equal(s[0].filhos[1].filtroColuna, 1);
  assert.deepEqual(s[0].filhos[0].opcoes, ['Nintendo', 'Sony']);
});

test('#208 leitor que some ao desfazer o container leva junto o Controle', () => {
  const tree = ligaEstado([
    { component: 'Controle', rotulo: 'x', var: 'x', tipo: 'numero', inicial: 1, min: 0, max: 10 },
    { component: 'Secao', layout: 'grid', filhos: [{ component: 'Controle', rotulo: 'y', var: 'y', tipo: 'numero', inicial: 1, min: 0, max: 10 }, { component: 'Simulador', entradas: [{ id: 'e', min: 0, max: 10 }], ligacoes: { e: 'y' } }] },
  ]);
  assert.deepEqual(tree.map((b: { component: string }) => b.component), ['Secao']);
});

test('#208 publicação com formato errado não publica (inicial de outro tipo, opção fora da lista)', async () => {
  const { publicacao } = await import('../../scripts/a2ui-state.mjs');
  assert.equal(publicacao({ component: 'Controle', var: 'a', tipo: 'numero', inicial: '5' }), null);
  assert.equal(publicacao({ component: 'Controle', var: 'a', tipo: 'opcao', inicial: 'X', opcoes: ['A', 'B'] }), null);
  assert.equal(publicacao({ component: 'Controle', var: 'a', tipo: 'opcao', inicial: '', opcoes: [{}, 'B'] }), null);
  assert.deepEqual(publicacao({ component: 'Controle', var: 'a', tipo: 'opcao', inicial: 'A', opcoes: ['A', 'B'] }), { var: 'a', tipo: 'opcao', inicial: 'A', opcoes: ['A', 'B'] });
});
