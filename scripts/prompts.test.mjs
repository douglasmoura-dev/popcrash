import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blocosGuide, selectComponents, GUIDE_ORDER, FORMATS, redacaoSystem, GUIDE_INTRO } from './prompts.mjs';
import { COMPONENTS } from './a2ui-catalog.mjs';

test('modo completo: todos os componentes da IA, na ordem, com Secao no fim', () => {
  const names = selectComponents({ mode: 'completo' });
  for (const n of GUIDE_ORDER) assert.ok(names.includes(n), n);
  assert.equal(names.at(-1), 'Secao');
  const g = blocosGuide({ mode: 'completo' });
  assert.ok(g.startsWith(GUIDE_INTRO));
  assert.ok(g.endsWith('.'));
  for (const n of names.filter((x) => x !== '__IMAGEM__')) assert.ok(g.includes(`{"component":"${n}"`), n);
  assert.ok(g.includes('"imagem"'), 'instrução de imagem (#148)');
  // Trailer e Galeria são só do código: nunca no prompt.
  assert.ok(!g.includes('"component":"Trailer"') && !g.includes('"component":"Galeria"'));
});

test('todo componente que a IA pode propor tem formato (registro ou FORMATS)', () => {
  for (const [n, c] of Object.entries(COMPONENTS)) {
    if (c.origem !== 'ia') continue;
    assert.ok(c.prompt || FORMATS[n], `sem formato: ${n}`);
  }
});

test('modo dinâmico: só o que o texto justifica, sempre com Secao e menor que o completo', () => {
  const text = 'Nintendo anuncia data do novo Zelda: chega em 12 de março de 2027 por R$ 349,90.';
  const names = selectComponents({ niche: 'games', text, mode: 'dinamico' });
  assert.ok(names.includes('Secao') && names.includes('__IMAGEM__'));
  assert.ok(names.includes('Precos') && names.includes('Calendario'));
  assert.ok(!names.includes('Requisitos') && !names.includes('Episodios') && !names.includes('Elenco'));
  assert.ok(blocosGuide({ niche: 'games', text, mode: 'dinamico' }).length < blocosGuide({ mode: 'completo' }).length * 0.75);
});

test('modo dinâmico respeita nichos vizinhos', () => {
  const text = 'Requisitos para PC: RTX 3060, 16 GB de RAM. Episódio 3 com elenco novo.';
  const tech = selectComponents({ niche: 'tech_ai', text, mode: 'dinamico' });
  assert.ok(tech.includes('Requisitos'));
  assert.ok(!tech.includes('Episodios'), 'Episodios não é de tech_ai nem games');
});

test('redação: versão strict acrescenta a instrução de reescrever do zero', () => {
  assert.ok(!redacaoSystem(false).includes('escreva do zero'));
  assert.ok(redacaoSystem(true).includes('escreva do zero'));
  assert.ok(redacaoSystem(false).includes('<noticia>'));
});
