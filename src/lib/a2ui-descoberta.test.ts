import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks, surfaceText, leaves } from '../../scripts/a2ui.mjs';
import { planBlocks } from '../../scripts/visual-plan.mjs';
import { selectComponents, blocosGuide } from '../../scripts/prompts.mjs';
import { buscaItens, decisaoCaminhos, decisaoPasso } from './interactive.ts';

// #205: descoberta e coleções (Checklist, Decisao, coleção no Objetos, duelo na Enquete).
const srcEdicoes = 'Starfall Odyssey chega em 3 edições. A Edição Padrão traz só o jogo base. A Edição Deluxe inclui o passe de temporada com duas expansões. A Edição de Colecionador traz a Deluxe, uma estátua de 30 cm e o artbook físico. Quem já tem o jogo base pode comprar o passe de temporada à parte.';
const decisao = {
  component: 'Decisao', titulo: 'Qual edição de Starfall Odyssey escolher?',
  perguntas: [
    { id: 'p1', texto: 'Você quer as expansões?', opcoes: [{ rotulo: 'Sim', proxima: 'p2' }, { rotulo: 'Não', resultado: 0 }] },
    { id: 'p2', texto: 'Coleciona itens físicos?', opcoes: [{ rotulo: 'Sim', resultado: 2 }, { rotulo: 'Não', resultado: 1 }] },
  ],
  resultados: [
    { nome: 'Edição Padrão', motivo: 'Só o jogo base, para quem quer jogar a campanha.' },
    { nome: 'Edição Deluxe', motivo: 'Inclui as duas expansões do passe.' },
    { nome: 'Edição de Colecionador', motivo: 'Tudo da Deluxe mais estátua e artbook.' },
  ],
};

test('Decisao: árvore citada passa e relê igual da superfície', () => {
  const [b] = validBlocks([decisao], srcEdicoes);
  assert.equal(b.component, 'Decisao');
  assert.equal(b.perguntas.length, 2);
  assert.equal(b.resultados.length, 3);
  const s = buildSurface([b], srcEdicoes);
  assert.deepEqual(JSON.parse(JSON.stringify(surfaceBlocks(s)))[0].resultados, b.resultados);
  assert.match(surfaceText(s), /Coleciona itens físicos/); // perguntas e motivos entram no anti-cópia
});

test('Decisao: resultado inventado cai e a opção que levava a ele some; ciclo impossível', () => {
  const ruim = structuredClone(decisao);
  ruim.resultados[2].nome = 'Edição Platina'; // não está na fonte
  ruim.perguntas[1].opcoes.push({ rotulo: 'Talvez', proxima: 'p1' }, { rotulo: 'Tanto faz', resultado: 0 }); // 'Talvez' volta para trás: cai
  const [b] = validBlocks([ruim], srcEdicoes);
  assert.ok(!JSON.stringify(b).includes('Platina'));
  assert.ok(!JSON.stringify(b).includes('Talvez'));
  assert.deepEqual(b.perguntas[1].opcoes.map((o: any) => o.rotulo), ['Não', 'Tanto faz']);
  assert.deepEqual(b.resultados.map((r: any) => r.nome), ['Edição Padrão', 'Edição Deluxe']);
  // Sem a 2ª pergunta válida, a opção da raiz que levava a ela cai e, com 1 opção só, o bloco some.
  const sem = structuredClone(decisao);
  sem.perguntas[1].opcoes = [{ rotulo: 'Sim', resultado: 2 }];
  assert.deepEqual(validBlocks([sem], srcEdicoes), []);
});

test('Decisao: sem 2 resultados alcançáveis, some', () => {
  const um = { ...decisao, perguntas: [{ id: 'p1', texto: 'Quer?', opcoes: [{ rotulo: 'Sim', resultado: 0 }, { rotulo: 'Não', resultado: 0 }] }] };
  assert.deepEqual(validBlocks([um], srcEdicoes), []);
  assert.deepEqual(validBlocks([{ ...decisao, perguntas: [{ id: 'P 1', texto: 'x', opcoes: [] }] }], srcEdicoes), []);
});

test('Decisao: caminhos e passos (regras transparentes)', () => {
  const [b] = validBlocks([decisao], srcEdicoes);
  const c = decisaoCaminhos(b.perguntas, b.resultados.length);
  assert.deepEqual(c[0], [[{ pergunta: 'Você quer as expansões?', resposta: 'Não' }]]);
  assert.equal(c[2][0].length, 2);
  assert.deepEqual(decisaoPasso(b.perguntas, 'p1', 0), { proxima: 'p2' });
  assert.deepEqual(decisaoPasso(b.perguntas, 'p2', 0), { resultado: 2 });
  assert.equal(decisaoPasso(b.perguntas, 'p2', 9), null);
});

const srcPreparo = 'Antes de jogar o beta de Starfall Odyssey, baixe o cliente do beta, atualize o driver de vídeo e libere 80 GB de espaço. Também é preciso vincular a conta da Steam e ativar a autenticação em duas etapas.';
test('Checklist: itens citados ficam, inventado cai, menos de 3 some', () => {
  const [b] = validBlocks([{ component: 'Checklist', titulo: 'Antes do beta', contexto: 'Starfall Odyssey', itens: [
    { nome: 'baixe o cliente do beta', detalhe: 'Sem ele o beta não abre.' }, { nome: 'atualize o driver de vídeo' },
    { nome: 'libere 80 GB de espaço' }, { nome: 'compre o passe VIP' },
  ] }], srcPreparo);
  assert.equal(b.component, 'Checklist');
  assert.equal(b.itens.length, 3);
  assert.equal(b.contexto, 'Starfall Odyssey');
  assert.deepEqual(validBlocks([{ component: 'Checklist', itens: [{ nome: 'baixe o cliente do beta' }, { nome: 'compre o passe VIP' }] }], srcPreparo), []);
});

const srcAmiibo = 'A Nintendo anunciou quatro amiibos de Zelda: Link, Zelda, Ganondorf e Mineru. Os quatro chegam em março. O amiibo de Link libera uma roupa no jogo.';
test('Objetos com coleção: 3+ itens viram coleção; tipo colecionável aceito', () => {
  const itens = ['Link', 'Zelda', 'Ganondorf', 'Mineru'].map((nome) => ({ nome, tipo: 'figura', descricao: `amiibo de ${nome}` }));
  const [b] = validBlocks([{ component: 'Objetos', universo: 'Zelda', colecao: true, itens }], srcAmiibo);
  assert.equal(b.colecao, true);
  assert.equal(b.titulo, 'Monte sua coleção');
  assert.equal(b.itens[0].tipo, 'figura');
  const [dois] = validBlocks([{ component: 'Objetos', colecao: true, itens: itens.slice(0, 2) }], srcAmiibo);
  assert.equal(dois.colecao, undefined);
});

test('Enquete com 2 opções vira duelo (decisão do código)', () => {
  const [d] = validBlocks([{ component: 'Enquete', pergunta: 'Quem vence?', opcoes: ['Link', 'Ganondorf'], formato: 'lista' }]);
  assert.equal(d.formato, 'duelo');
  const [l] = validBlocks([{ component: 'Enquete', pergunta: 'Qual?', opcoes: ['A', 'B', 'C'], formato: 'duelo' }]);
  assert.equal(l.formato, undefined);
});

test('composição: Checklist em Secao e Decisao em Abas (painel com rótulo do código)', () => {
  const src = `${srcEdicoes} ${srcPreparo}`;
  const secao = { component: 'Secao', layout: 'grid', filhos: [
    { component: 'Checklist', itens: [{ nome: 'baixe o cliente do beta' }, { nome: 'atualize o driver de vídeo' }, { nome: 'libere 80 GB de espaço' }] },
    decisao,
  ] };
  const [s] = validBlocks([secao], src);
  assert.deepEqual(s.filhos.map((f: any) => f.component), ['Checklist', 'Decisao']);
  const abas = { component: 'Abas', titulo: 'Starfall Odyssey', filhos: [decisao, secao.filhos[0]] };
  const [a] = validBlocks([abas], src);
  assert.equal(a.component, 'Abas');
  assert.deepEqual(leaves([a]).map((f: any) => f.component), ['Decisao', 'Checklist']);
});

test('motor: gatilhos escolhem Checklist e Decisao sozinhos e o guia do prompt explica', () => {
  assert.ok(selectComponents({ niche: 'games', text: srcPreparo, mode: 'dinamico' }).includes('Checklist'));
  assert.ok(selectComponents({ niche: 'games', text: srcEdicoes, mode: 'dinamico' }).includes('Decisao'));
  assert.ok(selectComponents({ niche: 'games', text: srcAmiibo, mode: 'dinamico' }).includes('Objetos'));
  assert.ok(!selectComponents({ niche: 'games', text: 'A Sony divulgou o lucro do trimestre.', mode: 'dinamico' }).includes('Decisao'));
  const g = blocosGuide();
  assert.match(g, /"component":"Checklist"/);
  assert.match(g, /"component":"Decisao"/);
  assert.match(g, /colecao true/);
});

test('plano: Decisao e Checklist entram numa matéria de games', () => {
  const blocos = validBlocks([decisao, { component: 'Checklist', itens: [{ nome: 'baixe o cliente do beta' }, { nome: 'atualize o driver de vídeo' }, { nome: 'libere 80 GB de espaço' }] }], `${srcEdicoes} ${srcPreparo}`);
  const plan = planBlocks(blocos, { niche: 'games' });
  assert.deepEqual(plan.map((b) => b.component).sort(), ['Checklist', 'Decisao']);
});

test('busca em listas: sem acento e sem caixa', () => {
  const itens = [{ nome: 'Ação' }, { nome: 'Terror' }];
  assert.deepEqual(buscaItens(itens, 'acao', (i) => [i.nome]), [{ nome: 'Ação' }]);
  assert.equal(buscaItens(itens, '  ', (i) => [i.nome]).length, 2);
});
