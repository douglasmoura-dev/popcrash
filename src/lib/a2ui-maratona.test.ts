import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks } from '../../scripts/a2ui.mjs';
import { stripSlugs, withWatchLinks, likePattern } from '../../scripts/watch-links.mjs';

const src = 'Para ver o MCU antes de Vingadores: Doomsday, comece por Homem de Ferro, de 2008, siga com Vingadores, de 2012, e Ultimato, de 2019. Todos estão no Disney+.';
const ai = { component: 'Maratona', ordem: 'lancamento', itens: [
  { nome: 'Homem de Ferro', ano: '2008', onde: 'Disney+', slug: 'link-da-ia' },
  { nome: 'Vingadores', ano: '2019' },
  { nome: 'Ultimato', ano: '2019' },
  { nome: 'Thor', ano: '2011' },
] };

test('#80 Maratona: itens citados, ano ligado ao item, sem link da IA', () => {
  const [b] = validBlocks(stripSlugs([ai]), src);
  assert.deepEqual(b.itens, [{ nome: 'Homem de Ferro', ano: '2008', onde: 'Disney+' }, { nome: 'Vingadores' }, { nome: 'Ultimato', ano: '2019' }]);
  assert.equal(b.ordem, 'lancamento');
});

test('#80 links para matérias publicadas, postos pelo código', async () => {
  const [b] = validBlocks(stripSlugs([ai]), src);
  const out = await withWatchLinks(buildSurface([b]), async (nome: string) => (nome === 'Ultimato' ? 'ultimato-volta-aos-cinemas' : null));
  const [m] = surfaceBlocks(out);
  assert.equal(m.itens[2].slug, 'ultimato-volta-aos-cinemas');
  assert.ok(!m.itens[0].slug);
  assert.equal(likePattern('100%_real'), '%100\\%\\_real%');
  const [bad] = validBlocks([{ ...b, itens: b.itens.map((i: any) => ({ ...i, slug: '../admin' })) }]);
  assert.ok(bad.itens.every((i: any) => !i.slug));
});
