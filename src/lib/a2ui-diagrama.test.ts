import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks } from '../../scripts/a2ui.mjs';
import * as quant from '../../scripts/quant.mjs';

const niveis = quant.niveis as (...a: any[]) => any;

test('#142 níveis: maior distância desde a raiz; ciclo marcado sem travar', () => {
  assert.deepEqual(niveis(['a', 'b', 'c', 'd'], [{ de: 'a', para: 'b' }, { de: 'a', para: 'c' }, { de: 'b', para: 'd' }, { de: 'c', para: 'd' }]).nivel, { a: 0, b: 1, c: 1, d: 2 });
  const c = niveis(['a', 'b', 'c'], [{ de: 'a', para: 'b' }, { de: 'b', para: 'c' }, { de: 'c', para: 'b' }]);
  assert.equal(c.ciclo, true);
  assert.equal(c.nivel.a, 0);
});

const rag = 'No novo sistema da empresa, o usuário envia a pergunta ao agente. O agente consulta o banco vetorial e recebe os trechos mais parecidos. Depois o agente manda os trechos ao modelo de linguagem, que escreve a resposta.';
const no = (id: string, rotulo: string, detalhe?: string) => ({ id, rotulo, ...(detalhe ? { detalhe } : {}) });

test('#142 Diagrama de pipeline: nós citados, conexões com os dois nós na mesma frase, níveis pelo código', () => {
  const [b] = validBlocks([{ component: 'Diagrama', titulo: 'Como o agente responde', nos: [
    no('u', 'usuário'), no('ag', 'agente', 'Recebe a pergunta do usuário e decide o que buscar'), no('bv', 'banco vetorial'), no('llm', 'modelo de linguagem', 'Escreve a resposta com os trechos'),
  ], conexoes: [{ de: 'u', para: 'ag', rotulo: 'pergunta' }, { de: 'ag', para: 'bv' }, { de: 'ag', para: 'llm' }] }], rag);
  assert.deepEqual(b.nos.map((n: any) => [n.id, n.nivel]), [['u', 0], ['ag', 1], ['bv', 2], ['llm', 2]]);
  assert.ok(b.nos[3].detalhe);
  const [back] = surfaceBlocks(buildSurface([b], ''));
  assert.deepEqual(back.nos, b.nos);
});

test('#142 Diagrama: conexão sem frase cai, nó inventado cai, menos de 3 nós ligados não vira bloco', () => {
  const [b] = validBlocks([{ component: 'Diagrama', nos: [no('u', 'usuário'), no('ag', 'agente'), no('bv', 'banco vetorial'), no('llm', 'modelo de linguagem'), no('gpu', 'cluster de GPUs')],
    conexoes: [{ de: 'u', para: 'ag' }, { de: 'ag', para: 'bv' }, { de: 'u', para: 'llm' }, { de: 'llm', para: 'gpu' }] }], rag);
  assert.deepEqual(b.conexoes, [{ de: 'u', para: 'ag' }, { de: 'ag', para: 'bv' }]);
  assert.deepEqual(b.nos.map((n: any) => n.id), ['u', 'ag', 'bv']);
  assert.equal(validBlocks([{ component: 'Diagrama', nos: [no('u', 'usuário'), no('ag', 'agente')], conexoes: [{ de: 'u', para: 'ag' }] }], rag).length, 0);
  // Detalhe que a fonte não sustenta é removido; o nó fica.
  const [d] = validBlocks([{ component: 'Diagrama', nos: [no('u', 'usuário'), no('ag', 'agente', 'Roda em servidores na Islândia com energia geotérmica'), no('bv', 'banco vetorial')], conexoes: [{ de: 'u', para: 'ag' }, { de: 'ag', para: 'bv' }] }], rag);
  assert.equal(d.nos[1].detalhe, undefined);
});
