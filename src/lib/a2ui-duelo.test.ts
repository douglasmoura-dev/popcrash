import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, surfaceBlocks, validBlocks, leaves } from '../../scripts/a2ui.mjs';
import { nomeOficial, withBarrasCapas } from '../../scripts/barras-capas.mjs';
import { stripPhotos } from '../../scripts/cast-photos.mjs';
import { menosTempo } from './duelo.ts';

test('destaque calculado: 21 contra 869 dias = 97,6% menos tempo', () => {
  assert.deepEqual(menosTempo([{ rotulo: 'GTA 6', valor: 21 }, { rotulo: 'GTA 5', valor: 869 }]), { mais: 'GTA 6', que: 'GTA 5', a: 21, b: 869, pct: '97,6' });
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

test('percentual sobre um valor com unidade vira Simulador (perda de autonomia)', async () => {
  const { simuladorCandidates } = await import('../../scripts/quant-extract.mjs');
  const t = 'Testes mostram que o carro elétrico perde até 18% da autonomia a 38 °C. Em dias de 32 °C, a perda de 12% da autonomia já aparece. O modelo anuncia 700 km de autonomia.';
  const [s] = validBlocks(simuladorCandidates(t), t) as any[];
  assert.equal(s.component, 'Simulador');
  assert.equal(s.constantes[0].valor, 18);
  assert.deepEqual([s.entradas[0].padrao, s.entradas[0].unidade], [700, 'km']);
  assert.equal(s.titulo, 'Simule a perda de autonomia');
  // Sem valor de partida com unidade, não inventa simulador.
  assert.deepEqual(simuladorCandidates('As ações caem 5% na bolsa hoje.'), []);
});

test('anúncios de evento: título, quem anunciou e data do texto', async () => {
  const { anunciosDoTexto } = await import('../../scripts/trailer.mjs');
  const t = 'Às 22h18, a Capcom mostrou o primeiro trailer de Resident Evil 10, previsto para 2027. Às 22h30, a Sony anunciou God of War 2 para PS6 com estreia em março.';
  assert.deepEqual(anunciosDoTexto(t), [
    { titulo: 'Resident Evil 10', quem: 'Capcom', data: '2027' },
    { titulo: 'God of War 2', quem: 'Sony', data: 'março' },
  ]);
});

test('estimativa marcada no item da comparação de tempo', async () => {
  const { tempoCandidates } = await import('../../scripts/ui-first.mjs');
  const t = 'Segundo a agência Alinea, GTA 6 atingiu 60 milhões de cópias em 21 dias. GTA 5 precisou de 869 dias para chegar à mesma marca de 60 milhões.';
  const [b] = validBlocks(tempoCandidates(t), t) as any[];
  assert.deepEqual(b.itens.map((i: any) => [i.rotulo, !!i.estimado]), [['GTA 6', true], ['GTA 5', false]]);
});

test('uso-a2ui conta o que está gravado e acha elegíveis sem o bloco', async () => {
  const { usoA2ui } = await import('../../scripts/uso-a2ui.mjs');
  const r = usoA2ui([{ id: 7, content: '<p>O carro perde até 18% da autonomia a 38 °C. O modelo anuncia 700 km de autonomia.</p>' }]);
  assert.equal(r.publicadas, 1);
  assert.deepEqual(r.elegiveis.Simulador, [7]);
  assert.ok(r.nuncaUsados.includes('Simulador'));
});

test('rótulo que não é nome de título não vira busca de capa', async () => {
  let chamadas = 0;
  const busca: any = async () => { chamadas++; return null; };
  const s = buildSurface([{ component: 'Barras', titulo: 'T', unidade: 'dias', itens: [{ rotulo: 'http://10.0.0.1/x', valor: 1 }, { rotulo: 'GTA 5', valor: 3 }] }]);
  await withBarrasCapas(s, 'games', busca);
  assert.equal(chamadas, 2); // só o GTA 5 (nome oficial e sigla)
});

test('capa com URL que não é https (javascript:, http:) não entra', async () => {
  const busca: any = async () => ({ cover_url: 'javascript:alert(1)', cover_credit: 'x', cover_source_url: 'http://10.0.0.1/' });
  const s = buildSurface([{ component: 'Barras', titulo: 'T', unidade: 'dias', itens: [{ rotulo: 'Jogo A', valor: 1 }, { rotulo: 'Jogo B', valor: 3 }] }]);
  const [b] = surfaceBlocks(await withBarrasCapas(s, 'games', busca)) as any[];
  assert.ok(b.itens.every((i: any) => !i.imagem));
});

test('comparação sem capa nas lojas usa a reserva (biblioteca visual)', async () => {
  const b = { component: 'Barras', titulo: 'Tempo', unidade: 'dias', itens: [{ rotulo: 'GTA 6', valor: 1 }, { rotulo: 'GTA 5', valor: 3 }] };
  const reserva = async (nome: string) => (nome === 'Grand Theft Auto VI' ? { url: 'https://img.popcrash.com.br/v/gta6.jpg', credito: 'Rockstar Games (divulgação)' } : null);
  const out = await withBarrasCapas(buildSurface([b]), 'games', async () => null, reserva);
  const [bar] = leaves(surfaceBlocks(out)).filter((x: any) => x.component === 'Barras') as any[];
  assert.equal(bar.itens[0].imagem.url, 'https://img.popcrash.com.br/v/gta6.jpg');
  assert.equal(bar.itens[1].imagem, undefined);
});
