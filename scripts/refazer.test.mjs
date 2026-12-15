import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, withSurface, splitContent, readBackup } from './a2ui.mjs';
import { comRollback, rollback, fila, jaRefeita, resumoBlocos, MOTOR_VERSAO } from './refazer.mjs';

const texto = '<p>A série teve 4,7 milhões no episódio 1.</p><p>Depois, 5,7 milhões no episódio 2 e 8,2 milhões no episódio 4.</p>';
const barras = buildSurface([{ component: 'Barras', titulo: 'Vendas', unidade: 'milhões', itens: [{ rotulo: 'A', valor: 2 }, { rotulo: 'B', valor: 3 }] }]);
const numeros = buildSurface([{ component: 'Destaques', titulo: 'Em resumo', itens: ['Um ponto importante da matéria', 'Outro ponto importante da matéria'] }]);

test('#273 reprocessar guarda a superfície anterior e o rollback volta exatamente ao gravado', () => {
  const antigo = withSurface(texto, barras);
  const novo = comRollback(antigo, withSurface(antigo, numeros));
  assert.equal(splitContent(novo).html, texto); // texto intacto, cópia invisível
  assert.deepEqual(resumoBlocos(novo), resumoBlocos(withSurface(texto, numeros)));
  assert.ok(jaRefeita(novo));
  assert.equal(rollback(novo), antigo);
  assert.equal(rollback(antigo), null);
});

test('#273 refazer de novo na mesma versão mantém a cópia de antes da versão; sem blocos volta a sem blocos', () => {
  const v1 = comRollback(texto, withSurface(texto, barras));
  const v2 = comRollback(v1, withSurface(v1, numeros));
  assert.equal(rollback(v2), texto);
  assert.equal(readBackup(v2).v, MOTOR_VERSAO);
});

test('#273 quem regrava a superfície (ao vivo) mantém a cópia de rollback', () => {
  const v1 = comRollback(withSurface(texto, barras), withSurface(texto, numeros));
  const aoVivo = withSurface(v1, barras);
  assert.ok(readBackup(aoVivo));
});

test('#273 fila: só elegíveis, sem as refeitas nesta versão, sem bloco primeiro', () => {
  const rows = [
    { id: 1, status: 'published', source_url: 'https://a.com/x', content: withSurface(texto, barras) },
    { id: 2, status: 'published', source_url: 'https://a.com/y', content: texto },
    { id: 3, status: 'draft', source_url: 'https://a.com/z', content: texto },
    { id: 4, status: 'published', source_url: '', content: texto },
    { id: 5, status: 'published', source_url: 'https://a.com/w', content: comRollback(texto, withSurface(texto, barras)) },
  ];
  assert.deepEqual(fila(rows).map((r) => r.id), [2, 1]);
  assert.deepEqual(fila(rows, { forcar: true }).map((r) => r.id).sort(), [1, 2, 5]);
});

test('#273 se o motor mexeu no texto (lista virou bloco), o rollback devolve o texto anterior', () => {
  const antigo = withSurface(`${texto}<ul><li>CPU: i5</li></ul>`, barras);
  const novo = comRollback(antigo, withSurface(texto, numeros));
  assert.equal(rollback(novo), antigo);
  const denovo = comRollback(novo, withSurface(texto, barras));
  assert.equal(rollback(denovo), antigo);
});
