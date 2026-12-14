import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks, splitContent, withSurface } from '../../scripts/a2ui.mjs';
import { planBlocks } from '../../scripts/visual-plan.mjs';
import { comFallback } from '../../scripts/quant-extract.mjs';
import { TRIGGERS, selectComponents } from '../../scripts/prompts.mjs';
import * as g from '../../scripts/grafos.mjs';

const ida = (blocks: any[], src: string) => {
  const surface = buildSurface(validBlocks(blocks, src), src)!;
  const lidos = splitContent(withSurface('<p>x</p>', surface)).blocks;
  assert.deepEqual(surfaceBlocks(surface), lidos);
  return lidos;
};
const no = (id: string, rotulo: string, extra: Record<string, string> = {}) => ({ id, rotulo, ...extra });

// ---------- Diagrama hierarquia / rede / habilidades ----------
const empresa = 'A Microsoft Gaming reúne três divisões. A Xbox Game Studios cuida dos estúdios internos da Microsoft Gaming. A Bethesda faz parte da Microsoft Gaming desde 2021. A Activision Blizzard também está sob a Microsoft Gaming. Dentro da Bethesda ficam a id Software e a Arkane. A Activision Blizzard controla a Blizzard, e a King é subsidiária da Activision Blizzard.';

test('#204 hierarquia: árvore decidida pelo código; nó com 2 pais vira rede', () => {
  const nos = [no('mg', 'Microsoft Gaming'), no('xgs', 'Xbox Game Studios'), no('be', 'Bethesda'), no('ab', 'Activision Blizzard'), no('id', 'id Software'), no('ar', 'Arkane'), no('king', 'King')];
  const conexoes = [{ de: 'mg', para: 'xgs' }, { de: 'mg', para: 'be' }, { de: 'mg', para: 'ab' }, { de: 'be', para: 'id' }, { de: 'be', para: 'ar' }, { de: 'ab', para: 'king' }];
  const [b] = ida([{ component: 'Diagrama', tipo: 'hierarquia', titulo: 'Quem está abaixo de quem', nos, conexoes }], empresa);
  assert.equal(b.tipo, 'hierarquia');
  const raiz = g.arvore(b.nos, b.conexoes);
  assert.equal(raiz.length, 1);
  assert.equal(raiz[0].no.rotulo, 'Microsoft Gaming');
  assert.deepEqual(raiz[0].filhos.map((f: any) => f.no.rotulo), ['Xbox Game Studios', 'Bethesda', 'Activision Blizzard']);
  // King com dois "pais" (Bethesda não está na frase da King: essa conexão cai; com a do Xbox também cai): continua árvore.
  const [c] = validBlocks([{ component: 'Diagrama', tipo: 'hierarquia', nos, conexoes: [...conexoes, { de: 'be', para: 'king' }] }], empresa);
  assert.equal(c.tipo, 'hierarquia');
  // Dois pais de verdade (as duas frases existem) não é árvore: o código troca para rede.
  const [d] = validBlocks([{ component: 'Diagrama', tipo: 'hierarquia', nos, conexoes: [...conexoes, { de: 'mg', para: 'id' }] }], `${empresa} A id Software responde direto à Microsoft Gaming.`);
  assert.equal(d.tipo, 'rede');
  assert.equal(g.ehArvore(['a', 'b', 'c'], [{ de: 'a', para: 'b' }, { de: 'b', para: 'c' }, { de: 'c', para: 'a' }]), false);
});

const rede = 'Na série, a Casa Atreides e a Casa Harkonnen são rivais há gerações. Os Fremen se aliaram à Casa Atreides depois da chegada a Arrakis. O Imperador Shaddam apoia a Casa Harkonnen na guerra. A Bene Gesserit manipula o Imperador Shaddam e a Casa Atreides ao mesmo tempo.';

test('#204 rede: tipo de relação só com pista na frase; sem pista, sem tipo', () => {
  const nos = [no('at', 'Casa Atreides'), no('hk', 'Casa Harkonnen'), no('fr', 'Fremen'), no('sh', 'Imperador Shaddam'), no('bg', 'Bene Gesserit')];
  const [b] = ida([{ component: 'Diagrama', tipo: 'rede', titulo: 'Quem está com quem', nos, conexoes: [
    { de: 'at', para: 'hk', tipo: 'rival' },
    { de: 'fr', para: 'at', tipo: 'aliado' },
    { de: 'sh', para: 'hk', tipo: 'aliado' },
    { de: 'bg', para: 'sh', tipo: 'parente' }, // inventado: nada de parentesco na frase
  ] }], rede);
  assert.equal(b.tipo, 'rede');
  assert.deepEqual(b.conexoes.map((k: any) => k.tipo ?? '-'), ['rival', 'aliado', 'aliado', '-']);
  assert.equal(g.tipoRelacao('rival', 'X e Y são amigos'), '');
});

const arvoreHab = 'Na árvore de talentos do guerreiro, Investida é a habilidade inicial e custa 1 ponto. Golpe Duplo custa 2 pontos e exige Investida. Fúria custa 3 pontos e desbloqueia depois de Golpe Duplo. Escudo de Ferro custa 2 pontos e também exige Investida.';

test('#204 habilidades: custo citado na frase da habilidade; build respeita pré-requisitos', () => {
  const [b] = ida([{ component: 'Diagrama', tipo: 'habilidades', titulo: 'Árvore do guerreiro', nos: [
    no('inv', 'Investida', { custo: '1 ponto' }), no('gd', 'Golpe Duplo', { custo: '2 pontos' }), no('fu', 'Fúria', { custo: '5 pontos' }), no('ef', 'Escudo de Ferro', { custo: '2 pontos' }),
  ], conexoes: [{ de: 'inv', para: 'gd' }, { de: 'gd', para: 'fu' }, { de: 'inv', para: 'ef' }] }], arvoreHab);
  assert.equal(b.tipo, 'habilidades');
  assert.deepEqual(b.nos.map((n: any) => [n.id, n.nivel, n.custo ?? '-']), [['inv', 0, '1 ponto'], ['gd', 1, '2 pontos'], ['fu', 2, '-'], ['ef', 1, '2 pontos']]);
  let build = g.alternaHabilidade(new Set(), 'fu', b.conexoes);
  assert.equal(build.size, 0, 'sem requisito não marca');
  build = g.alternaHabilidade(g.alternaHabilidade(g.alternaHabilidade(new Set(), 'inv', b.conexoes), 'gd', b.conexoes), 'fu', b.conexoes);
  assert.deepEqual([...build].sort(), ['fu', 'gd', 'inv']);
  build = g.alternaHabilidade(build, 'inv', b.conexoes);
  assert.equal(build.size, 0, 'desmarcar a base tira quem depende');
  // Fluxo e arquitetura antigos continuam iguais (sem custo nem tipo).
  const [f] = validBlocks([{ component: 'Diagrama', tipo: 'fluxo', nos: [no('inv', 'Investida', { custo: '1 ponto' }), no('gd', 'Golpe Duplo'), no('fu', 'Fúria')], conexoes: [{ de: 'inv', para: 'gd', tipo: 'depende' }, { de: 'gd', para: 'fu' }] }], arvoreHab);
  assert.equal(f.nos[0].custo, undefined);
  assert.equal(f.conexoes[0].tipo, undefined);
});

// ---------- Chaveamento ----------
const mundial = 'O Mundial de League of Legends chegou à reta final em Londres. Nas quartas de final, a T1 eliminou a Top Esports por 3 a 0 e a Gen G bateu a Weibo por 3 a 1. Nas semifinais, a T1 venceu a Gen G por 3 a 2. Na outra semifinal, a Hanwha Life perdeu para a Bilibili Gaming por 1 a 3. A grande final, entre T1 e Bilibili Gaming, está marcada para 2 de novembro.';

test('#204 Chaveamento: vencedor e placar da frase (não da IA), estado e regras do código', () => {
  const [b] = ida([{ component: 'Chaveamento', torneio: 'Mundial de League of Legends', fases: [
    { nome: 'quartas de final', partidas: [{ a: 'T1', b: 'Top Esports', vencedor: 'Top Esports' }, { a: 'Gen G', b: 'Weibo' }] },
    { nome: 'semifinais', partidas: [{ a: 'T1', b: 'Gen G' }, { a: 'Hanwha Life', b: 'Bilibili Gaming', placar: '9 x 0' }, { a: 'Top Esports', b: 'Weibo' }] },
    { nome: 'final', partidas: [{ a: 'T1', b: 'Bilibili Gaming', data: '2 de novembro' }] },
  ] }], mundial);
  const jogos = b.fases.flatMap((f: any) => f.partidas.map((p: any) => `${p.a}|${p.b}|${p.vencedor ?? '-'}|${p.placar ?? '-'}|${p.estado}`));
  assert.deepEqual(jogos, [
    'T1|Top Esports|T1|3 × 0|encerrada',
    'Gen G|Weibo|Gen G|3 × 1|encerrada',
    'T1|Gen G|T1|3 × 2|encerrada',
    'Hanwha Life|Bilibili Gaming|Bilibili Gaming|1 × 3|encerrada',
    'T1|Bilibili Gaming|-|-|agendada',
  ]);
  assert.equal(b.campeao, undefined, 'final ainda não jogada: sem campeão');
  assert.deepEqual(b.fases.map((f: any) => f.nome), ['quartas de final', 'semifinais', 'final']);
});

test('#204 Chaveamento: eliminado não volta, time inventado cai, campeão só com a final decidida', () => {
  const src = `${mundial} Na final, a T1 derrotou a Bilibili Gaming por 3 a 1 e ficou com o título.`;
  const [b] = validBlocks([{ component: 'Chaveamento', fases: [
    { nome: 'semifinais', partidas: [{ a: 'T1', b: 'Gen G' }, { a: 'Hanwha Life', b: 'Bilibili Gaming' }] },
    { nome: 'final', partidas: [{ a: 'T1', b: 'Bilibili Gaming' }, { a: 'Gen G', b: 'Weibo' }, { a: 'Fnatic', b: 'T1' }] },
  ] }], src);
  assert.deepEqual(b.fases[1].partidas.map((p: any) => `${p.a}-${p.b}`), ['T1-Bilibili Gaming']);
  assert.equal(b.campeao, 'T1');
  assert.equal(validBlocks([{ component: 'Chaveamento', fases: [{ nome: 'final', partidas: [{ a: 'T1', b: 'Fnatic' }] }] }], src).length, 0);
});

test('#204 Chaveamento: motor monta sozinho a partir da fonte (sem IA), e nada fora da fonte', () => {
  const src = 'Nas quartas de final, a Furia eliminou a MIBR e a Vitality bateu a Spirit. Nas semifinais, a Vitality venceu a Furia por 2 a 1. Na final, a Vitality derrotou a MOUZ e levantou a taça.';
  const cand = g.chaveamentoCandidates(src);
  assert.equal(cand.length, 1);
  const planned = planBlocks(validBlocks(comFallback([], { source: src }), src), { niche: 'games' });
  const ch = planned.find((x: any) => x.component === 'Chaveamento');
  assert.ok(ch, 'o motor escolheu o Chaveamento sozinho');
  assert.deepEqual(ch.fases.map((f: any) => f.nome), ['Quartas de final', 'Semifinal', 'Final']);
  assert.equal(ch.fases[1].partidas[0].placar, '2 × 1');
  // MOUZ não jogou semifinal citada, mas a final é citada: entra; campeão do código.
  assert.equal(ch.campeao, 'Vitality');
  assert.deepEqual(g.chaveamentoCandidates('A Vitality venceu a Furia por 2 a 1 num amistoso.'), []);
});

// ---------- Draft ----------
const lol = 'No jogo 1 da final, a T1 baniu Azir e a Bilibili Gaming baniu Ahri. A T1 escolheu Orianna como primeira escolha. Em seguida, a Bilibili Gaming escolheu Rumble e depois Vi. A T1 respondeu com Lee Sin.';

test('#204 Draft: ordem pela fonte, veto só com pista, escolha inventada cai, ida e volta', () => {
  const [b] = ida([{ component: 'Draft', evento: 'jogo 1 da final', picks: [
    { equipe: 'T1', acao: 'escolha', escolha: 'Orianna' },
    { equipe: 'T1', acao: 'veto', escolha: 'Azir' },
    { equipe: 'Bilibili Gaming', acao: 'veto', escolha: 'Ahri' },
    { equipe: 'Bilibili Gaming', acao: 'escolha', escolha: 'Rumble' },
    { equipe: 'Bilibili Gaming', acao: 'escolha', escolha: 'Vi' },
    { equipe: 'T1', acao: 'veto', escolha: 'Lee Sin' }, // a frase não diz veto: vira escolha
    { equipe: 'T1', acao: 'escolha', escolha: 'Jinx' }, // não está na fonte
  ] }], lol);
  assert.deepEqual(b.picks.map((p: any) => `${p.equipe}:${p.acao}:${p.escolha}`), [
    'T1:veto:Azir', 'Bilibili Gaming:veto:Ahri', 'T1:escolha:Orianna', 'Bilibili Gaming:escolha:Rumble', 'Bilibili Gaming:escolha:Vi', 'T1:escolha:Lee Sin',
  ]);
  const q = g.quadroDraft(b.picks, 3);
  assert.deepEqual(q, [{ equipe: 'T1', escolhas: ['Orianna'], vetos: ['Azir'] }, { equipe: 'Bilibili Gaming', escolhas: [], vetos: ['Ahri'] }]);
});

test('#204 Draft de liga: número da escolha só se citado; ordem pelo número', () => {
  const nba = 'No Draft da NBA, o San Antonio Spurs escolheu Cooper Flagg com a escolha 1. O Charlotte Hornets ficou com Dylan Harper na escolha 2, e o Portland Trail Blazers pegou Ace Bailey na 3.';
  const [b] = validBlocks([{ component: 'Draft', picks: [
    { numero: 3, equipe: 'Portland Trail Blazers', escolha: 'Ace Bailey' },
    { numero: 1, equipe: 'San Antonio Spurs', escolha: 'Cooper Flagg' },
    { numero: 2, equipe: 'Charlotte Hornets', escolha: 'Dylan Harper' },
  ] }], nba);
  assert.deepEqual(b.picks.map((p: any) => `${p.numero}:${p.escolha}`), ['1:Cooper Flagg', '2:Dylan Harper', '3:Ace Bailey']);
  const [c] = validBlocks([{ component: 'Draft', picks: [{ numero: 7, equipe: 'San Antonio Spurs', escolha: 'Cooper Flagg' }, { equipe: 'Charlotte Hornets', escolha: 'Dylan Harper' }, { equipe: 'Portland Trail Blazers', escolha: 'Ace Bailey' }] }], nba);
  assert.equal(c.picks[0].numero, undefined, 'número 7 não está na frase');
});

// ---------- Composição e seleção automática ----------
test('#204 composição: Chaveamento e Draft dentro de Abas (painéis com rótulo do código) e de Secao', () => {
  const src = `${mundial} ${lol}`;
  const chave = { component: 'Chaveamento', fases: [{ nome: 'semifinais', partidas: [{ a: 'T1', b: 'Gen G' }, { a: 'Hanwha Life', b: 'Bilibili Gaming' }] }] };
  const draft = { component: 'Draft', picks: [{ equipe: 'T1', acao: 'veto', escolha: 'Azir' }, { equipe: 'Bilibili Gaming', acao: 'veto', escolha: 'Ahri' }, { equipe: 'T1', escolha: 'Orianna' }] };
  const [abas] = ida([{ component: 'Abas', titulo: 'A final', filhos: [chave, draft] }], src);
  assert.equal(abas.component, 'Abas');
  assert.deepEqual(abas.filhos.map((f: any) => f.component), ['Chaveamento', 'Draft']);
  const [sec] = ida([{ component: 'Secao', layout: 'lista', filhos: [chave, draft] }], src);
  assert.deepEqual(sec.filhos.map((f: any) => f.component), ['Chaveamento', 'Draft']);
  // Aba com uma Secao (composição completa) dentro.
  const [nested] = ida([{ component: 'Abas', filhos: [{ component: 'Secao', layout: 'lista', filhos: [chave, draft] }, { component: 'Diagrama', tipo: 'rede', nos: [no('t1', 'T1'), no('blg', 'Bilibili Gaming'), no('gen', 'Gen G')], conexoes: [{ de: 't1', para: 'gen', tipo: 'rival' }, { de: 'blg', para: 't1', tipo: 'rival' }] }] }], src);
  assert.equal(nested.component, 'Abas');
  assert.equal(nested.filhos[0].component, 'Secao');
});

test('#204 gatilhos: o motor oferece os componentes certos para a notícia', () => {
  const n = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  assert.ok(TRIGGERS.Chaveamento(n(mundial)));
  assert.ok(!TRIGGERS.Chaveamento(n('A Nintendo anunciou um novo Zelda para 2027.')));
  assert.ok(TRIGGERS.Draft(n(lol)));
  assert.ok(TRIGGERS.Diagrama(n(arvoreHab)));
  assert.ok(TRIGGERS.Diagrama(n(empresa)));
  const din = selectComponents({ niche: 'games', text: `${mundial} ${lol}`, mode: 'dinamico' });
  assert.ok(din.includes('Chaveamento') && din.includes('Draft'));
  assert.ok(!selectComponents({ niche: 'tech_ai', text: 'A OpenAI lançou um modelo.', mode: 'dinamico' }).includes('Chaveamento'));
});

test('#204 plano visual: Chaveamento e Draft soltos viram Abas sozinhos (um lugar no orçamento)', () => {
  const src = `${mundial} ${lol}`;
  const blocos = validBlocks([
    { component: 'Chaveamento', fases: [{ nome: 'semifinais', partidas: [{ a: 'T1', b: 'Gen G' }, { a: 'Hanwha Life', b: 'Bilibili Gaming' }] }] },
    { component: 'Draft', picks: [{ equipe: 'T1', acao: 'veto', escolha: 'Azir' }, { equipe: 'Bilibili Gaming', acao: 'veto', escolha: 'Ahri' }, { equipe: 'T1', escolha: 'Orianna' }] },
  ], src);
  const [abas, ...resto] = planBlocks(blocos, { niche: 'games' });
  assert.equal(abas.component, 'Abas');
  assert.deepEqual(abas.filhos.map((f: any) => f.component), ['Chaveamento', 'Draft']);
  assert.equal(resto.length, 0);
});

test('#204 entradas malformadas não travam: ciclo na árvore, listas inválidas, draft vazio', () => {
  const r = g.arvore([{ id: 'a', rotulo: 'A' }, { id: 'b', rotulo: 'B' }, { id: 'c', rotulo: 'C' }], [{ de: 'a', para: 'b' }, { de: 'b', para: 'c' }, { de: 'c', para: 'b' }]);
  assert.equal(r.length, 1);
  assert.equal(r[0].filhos[0].filhos[0].filhos.length, 0, 'ciclo cortado');
  assert.deepEqual(g.arvore(null as any, 'x' as any), []);
  assert.equal(g.ehArvore(null as any, null as any), false);
  assert.deepEqual(g.regrasChave(null as any), { fases: [], campeao: '' });
  assert.deepEqual(g.quadroDraft(undefined as any), []);
  assert.deepEqual(g.ordemDraft(null as any), []);
  assert.equal(g.alternaHabilidade(new Set(), 'x', null as any).size, 1);
  assert.deepEqual(g.chaveamentoCandidates(''), []);
  assert.equal(validBlocks([{ component: 'Draft', picks: [] }], lol).length, 0);
  assert.equal(validBlocks([{ component: 'Chaveamento', fases: 'x' }], mundial).length, 0);
});
