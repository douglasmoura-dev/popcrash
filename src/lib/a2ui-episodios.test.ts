import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks, surfaceText } from '../../scripts/a2ui.mjs';

const src = 'A segunda temporada de Frieren estreia na Crunchyroll no Brasil em 16 de janeiro. O episódio A Jornada Continua sai em 16 de janeiro e O Mago do Norte chega em 23 de janeiro.';
const ep = (titulo: string, extra = {}) => ({ titulo, ...extra });

test('#88 Episódios: data do episódio certo, onde assistir e spoiler opt-in', () => {
  const [b] = validBlocks([{ component: 'Episodios', serie: 'Frieren', onde: [{ servico: 'Crunchyroll', regiao: 'Brasil', data: '16 de janeiro' }, { servico: 'Netflix' }], itens: [
    ep('A Jornada Continua', { numero: '1', data: '16 de janeiro', resumo: 'Frieren reencontra um velho amigo', spoiler: true }),
    ep('O Mago do Norte', { numero: 'S02E02', data: '16 de janeiro' }),
    ep('Episódio inventado', { data: '30 de janeiro' }),
  ] }], src);
  assert.equal(b.serie, 'Frieren');
  assert.deepEqual(b.onde, [{ servico: 'Crunchyroll', regiao: 'Brasil', data: '16 de janeiro' }]);
  assert.deepEqual(b.itens[0], { numero: '1', titulo: 'A Jornada Continua', data: '16 de janeiro', resumo: 'Frieren reencontra um velho amigo', spoiler: true });
  // Data de outro episódio cai; número fora do padrão cai.
  assert.deepEqual(b.itens[1], { numero: 'S02E02', titulo: 'O Mago do Norte' });
  assert.equal(b.itens.length, 2);
});

test('#88 Episódios: só onde assistir vale; nada citado cai', () => {
  const [b] = validBlocks([{ component: 'Episodios', onde: [{ servico: 'Crunchyroll' }], itens: [ep('A Jornada Continua')] }], src);
  assert.deepEqual(b.itens, []);
  assert.equal(validBlocks([{ component: 'Episodios', onde: [{ servico: 'Netflix' }], itens: [ep('Outro')] }], src).length, 0);
});

test('#88 Episódios: ida e volta e resumo no anti-cópia', () => {
  const surface = buildSurface([{ component: 'Episodios', itens: [ep('A Jornada Continua', { resumo: 'um reencontro', spoiler: true }), ep('O Mago do Norte')] }], src);
  const [b] = surfaceBlocks(surface);
  assert.equal(b.itens[0].spoiler, true);
  assert.match(surfaceText(surface), /um reencontro/);
});
