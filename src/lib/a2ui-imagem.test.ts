import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, surfaceBlocks, withImages, splitContent, withSurface } from '../../scripts/a2ui.mjs';

const src = 'Hades II chega em 25 de setembro para PC e Switch. O jogo vendeu 1 milhão de cópias e teve 300 mil jogadores simultâneos.';
const ficha = { component: 'FichaJogo', nome: 'Hades II', plataformas: ['PC', 'Switch'], imagem: { pedido: { entidade: 'Hades II', tipo: 'game', enquadramento: 'keyart', alt: 'Arte de Hades II' } } };
const numeros = { component: 'Numeros', itens: [{ valor: '1 milhão', rotulo: 'cópias' }, { valor: '300 mil', rotulo: 'jogadores simultâneos' }], imagem: { pedido: { entidade: 'Hades II' } } };
const asset = { url: 'https://img.popcrash.com.br/v/hades2.webp', width: 1600, height: 900, credit: 'Supergiant Games', license: 'press kit', rights: 'press_kit', sourcePage: 'https://store.steampowered.com/app/1145350/' };

test('#148 pedido de imagem: entidade citada vira pedido na geração; resolvido antes de gravar', async () => {
  const s = buildSurface([ficha], src)!;
  assert.deepEqual(s.createSurface.components[1].imagem, { pedido: { entidade: 'Hades II', tipo: 'game', enquadramento: 'keyart', alt: 'Arte de Hades II' } });
  const pedidos: any[] = [];
  const r = await withImages(s, async (req: any) => { pedidos.push(req); return asset; });
  assert.equal(pedidos[0].entity.name, 'Hades II');
  assert.equal(pedidos[0].purpose, 'inline');
  const [b] = splitContent(withSurface('<p>x</p>', r)).blocks;
  assert.deepEqual(b.imagem, { url: asset.url, alt: 'Arte de Hades II', credito: 'Supergiant Games', licenca: 'press kit', width: 1600, height: 900, pagina: 'https://store.steampowered.com/app/1145350/' });
});

test('#148 sem asset publicável, entidade fora da fonte ou URL da IA: bloco fica sem imagem', async () => {
  const s = buildSurface([ficha], src)!;
  const r = await withImages(s, async () => null);
  assert.equal(surfaceBlocks(r)[0].imagem, undefined);
  const semDireito = await withImages(s, async () => ({ ...asset, rights: 'unknown' }));
  assert.equal(surfaceBlocks(semDireito)[0].imagem, undefined);
  const fora = buildSurface([{ ...ficha, imagem: { pedido: { entidade: 'God of War' } } }], src)!;
  assert.equal(fora.createSurface.components[1].imagem, undefined);
  // URL escrita pela IA em host fora da lista não passa; pedido não resolvido nunca sai na leitura.
  const url = buildSurface([{ ...ficha, imagem: { url: 'https://evil.example/x.jpg', alt: 'x', credito: 'x', licenca: 'x' } }], src)!;
  assert.equal(url.createSurface.components[1].imagem, undefined);
  // Nem URL de host permitido: na geração a IA só pede.
  const r2 = buildSurface([{ ...ficha, imagem: { url: asset.url, alt: 'x', credito: 'x', licenca: 'x' } }], src)!;
  assert.equal(r2.createSurface.components[1].imagem, undefined);
  assert.equal(surfaceBlocks(s)[0].imagem, undefined);
});

test('#148 orçamento: no máximo 2 imagens por matéria; componente sem slot ignora imagem', () => {
  const cron = { component: 'Cronologia', eventos: [{ data: '25 de setembro', texto: 'lançamento' }, { data: '25 de setembro', texto: 'x' }], imagem: { pedido: { entidade: 'Hades II' } } };
  const destaques = { component: 'Destaques', itens: ['Sai para PC e Switch', 'Vendas fortes'], imagem: { pedido: { entidade: 'Hades II' } } };
  const s = buildSurface([ficha, numeros, destaques, cron], src)!;
  const com = s.createSurface.components.filter((c: any) => c.imagem);
  assert.equal(com.length, 2);
  assert.ok(!s.createSurface.components.some((c: any) => c.component === 'Cronologia' && c.imagem));
});
