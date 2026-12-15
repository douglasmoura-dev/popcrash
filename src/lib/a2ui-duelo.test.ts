import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, surfaceBlocks, validBlocks } from '../../scripts/a2ui.mjs';
import { nomeOficial, withBarrasCapas } from '../../scripts/barras-capas.mjs';
import { stripPhotos } from '../../scripts/cast-photos.mjs';
import { menosTempo } from './duelo.ts';

test('destaque calculado: 21 contra 869 dias = 97,6% menos tempo', () => {
  assert.deepEqual(menosTempo([{ rotulo: 'GTA 6', valor: 21 }, { rotulo: 'GTA 5', valor: 869 }]), { mais: 'GTA 6', que: 'GTA 5', pct: '97,6' });
  assert.equal(menosTempo([{ rotulo: 'A', valor: 3 }, { rotulo: 'B', valor: 3 }]), null);
});

test('sigla vira nome da loja', () => {
  assert.equal(nomeOficial('GTA 5'), 'Grand Theft Auto V');
  assert.equal(nomeOficial('GTA 6'), 'Grand Theft Auto VI');
  assert.equal(nomeOficial('Vingadores: Ultimato'), 'Vingadores: Ultimato');
});

test('capa oficial entra só pelo código; a da IA sai', async () => {
  const fonte = 'GTA 6 levou 21 dias. GTA 5 precisou de 869 dias.';
  const ia = [{ component: 'Barras', titulo: 'Tempo', unidade: 'dias', itens: [
    { rotulo: 'GTA 6', valor: 21, imagem: { url: 'https://image.tmdb.org/t/p/x.jpg', credito: 'falsa' } },
    { rotulo: 'GTA 5', valor: 869 }] }];
  const [b] = validBlocks(stripPhotos(ia), fonte) as any[];
  assert.ok(b.itens.every((i: any) => !i.imagem));
  const busca: any = async (q: string) => (q === 'Grand Theft Auto V'
    ? { cover_url: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/271590/library_hero.jpg', cover_credit: 'Grand Theft Auto V (divulgação / Steam)', cover_source_url: 'https://store.steampowered.com/app/271590/' }
    : null);
  const out = await withBarrasCapas(buildSurface([b]), 'games', busca);
  const [c] = surfaceBlocks(out) as any[];
  assert.equal(c.itens[1].imagem.pagina, 'https://store.steampowered.com/app/271590/');
  assert.equal(c.itens[0].imagem, undefined);
});
