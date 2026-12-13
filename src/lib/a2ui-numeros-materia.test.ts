import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, numerosDaMateria } from '../../scripts/a2ui.mjs';

const fonte = 'O áudio tem 97% de chance de ser IA. Em outra notícia, o PIB do Brasil em 2027 será de US$ 2,796 trilhões. O vídeo teve 3 milhões de views.';

test('Numeros: rótulo longo corta em palavra inteira, sem parêntese aberto', () => {
  const [b] = validBlocks([{ component: 'Numeros', itens: [
    { valor: '97%', rotulo: 'Probabilidade de o áudio ter sido sintetizado por IA (ferramenta de detecção usada pela reportagem original do Jornal Nacional)' },
    { valor: '3 milhões', rotulo: 'views' },
  ] }], fonte);
  const r = b.itens[0].rotulo;
  assert.ok(r.endsWith('…'), r);
  assert.ok(r.length <= 90, r);
  assert.ok(!r.includes('('), r);
});

test('Numeros: só números que também estão no texto da matéria', () => {
  const blocos = validBlocks([{ component: 'Numeros', itens: [
    { valor: '97%', rotulo: 'chance de ser IA' },
    { valor: 'US$ 2,796 trilhões', rotulo: 'PIB projetado' },
    { valor: '3 milhões', rotulo: 'visualizações' },
  ] }], fonte);
  const materia = '<p>Uma ferramenta deu 97% de chance de o áudio ser IA, e o vídeo passou de 3 milhões de visualizações.</p>';
  const [b] = numerosDaMateria(blocos, materia);
  assert.deepEqual(b.itens.map((i: { valor: string }) => i.valor), ['97%', '3 milhões']);
  assert.equal(numerosDaMateria(blocos, '<p>Só 97% aparece aqui.</p>').length, 0);
  assert.equal(numerosDaMateria(blocos, '').length, 1);
});
