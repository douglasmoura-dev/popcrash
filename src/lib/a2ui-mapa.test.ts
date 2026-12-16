import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks } from '../../scripts/a2ui.mjs';
import { geocode, stripGeo, withGeo, buscaDoLugar, withMapaDoTexto, lugaresDoTexto } from '../../scripts/geo.mjs';
import { vistaMapa, camadasDe } from '../../scripts/mapa-vista.mjs';
import { ligaEstado } from '../../scripts/a2ui-state.mjs';
import { planBlocks, CAMADA_VAR } from '../../scripts/visual-plan.mjs';

const src = 'A turnê passa por São Paulo em 10 de maio, com show no estádio. Depois segue para Buenos Aires, onde a banda abre uma loja temporária. Em Santiago haverá outro show, e Lima recebe a última loja temporária da turnê.';
const mapa = { component: 'Mapa', titulo: 'Por onde a turnê passa', locais: [
  { nome: 'São Paulo', descricao: 'A turnê passa por São Paulo com show no estádio', camada: 'show' },
  { nome: 'Buenos Aires', descricao: 'A banda abre uma loja temporária em Buenos Aires', camada: 'loja' },
  { nome: 'Santiago', camada: 'show' },
  { nome: 'Lima', camada: 'loja' },
  { nome: 'Tóquio', camada: 'show' },
] };
const COORD: Record<string, [string, number, number]> = { 'São Paulo': ['Q174', -23.55, -46.63], 'Buenos Aires': ['Q1486', -34.6, -58.38], Santiago: ['Q2887', -33.45, -70.66], Lima: ['Q2868', -12.06, -77.04] };
const api = async (p: Record<string, string>) => {
  if (p.action === 'wbsearchentities') { const c = COORD[p.search]; return { search: c ? [{ id: c[0], label: p.search }] : [] }; }
  const [nome, c] = Object.entries(COORD).find(([, v]) => v[0] === p.ids)!;
  return { entities: { [c[0]]: { claims: { P625: [{ mainsnak: { datavalue: { value: { latitude: c[1], longitude: c[2], globe: 'http://www.wikidata.org/entity/Q2' } } } }] } } }, nome };
};

test('#208 Mapa: lugar fora da fonte cai; camada só citada; descrição só com apoio na frase do lugar', () => {
  const [b] = validBlocks([mapa], src);
  assert.deepEqual(b.locais.map((l: any) => l.nome), ['São Paulo', 'Buenos Aires', 'Santiago', 'Lima']);
  assert.equal(b.locais[0].camada, 'show');
  assert.ok(b.locais[0].descricao);
  assert.equal(validBlocks([{ component: 'Mapa', locais: [{ nome: 'São Paulo' }, { nome: 'Paris' }] }], src).length, 0);
});

test('#208 Mapa: IA não manda coordenada; o código põe (Wikidata) e mapa com menos de 2 pontos sai', async () => {
  const comGeo = { ...mapa, locais: mapa.locais.map((l) => ({ ...l, geo: { lat: 0, lon: 0, fonte: 'Wikidata', pagina: 'https://www.wikidata.org/wiki/Q1' } })) };
  const [limpo] = stripGeo([comGeo]);
  assert.ok(limpo.locais.every((l: any) => !l.geo));
  assert.deepEqual(await geocode('São Paulo', api), { lat: -23.55, lon: -46.63, fonte: 'Wikidata', pagina: 'https://www.wikidata.org/wiki/Q174' });
  assert.equal(await geocode('Atlântida', api), null);
  const s = await withGeo(buildSurface(validBlocks([mapa], src), src), api);
  const [b] = surfaceBlocks(s);
  assert.equal(b.locais.filter((l: any) => l.geo).length, 4);
  const poucos = buildSurface(validBlocks([{ component: 'Mapa', locais: [{ nome: 'São Paulo' }, { nome: 'Lima' }] }, { component: 'Numeros', itens: [{ valor: '10 de maio', rotulo: 'x' }] }], src), src);
  const semMapa = await withGeo(poucos, async () => ({ search: [] }));
  assert.ok(!surfaceBlocks(semMapa).some((x: any) => x.component === 'Mapa'));
});

test('#208 vista do mapa: recorte com folga, razão limitada, pontos numerados; sem coordenada, sem vista', () => {
  const locais = Object.entries(COORD).map(([nome, [, lat, lon]]) => ({ nome, geo: { lat, lon, fonte: 'Wikidata', pagina: '' } }));
  const v = vistaMapa(locais)!;
  const [x, y, w, h] = v.viewBox.split(' ').map(Number);
  assert.ok(w / h >= 1.25 && w / h <= 2.2);
  assert.ok(v.pontos.every((p) => p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h));
  assert.deepEqual(v.pontos.map((p) => p.n), [1, 2, 3, 4]);
  assert.equal(vistaMapa([{ nome: 'X' }]), null);
  assert.deepEqual(camadasDe([{ camada: 'Show' }, { camada: 'show' }, { camada: 'Loja' }, {}]), ['show', 'Loja']);
});

test('#208 camadas: Controle só liga com camada existente; plano cria o filtro sozinho', () => {
  const [b] = validBlocks([mapa], src);
  const inventado = ligaEstado([{ component: 'Controle', rotulo: 'Mostrar', var: 'c', tipo: 'opcao', opcoes: ['show', 'museu'] }, { ...b, ligacoes: { camada: 'c' } }]);
  assert.ok(!inventado.some((x: any) => x.ligacoes?.camada));
  const plan = planBlocks([b], { niche: 'cultura_pop', content: '<p>a</p><p>b</p><p>c</p><p>d</p>' });
  const sec = plan.find((x: any) => x.component === 'Secao');
  assert.ok(sec);
  assert.deepEqual(sec.filhos[0].opcoes, ['show', 'loja']);
  assert.equal(sec.filhos[1].ligacoes.camada, CAMADA_VAR);
});

test('região citada como grupo busca o continente ("Países europeus" ficava sem ponto)', () => {
  assert.equal(buscaDoLugar('Países europeus'), 'Europa');
  assert.equal(buscaDoLugar('demais países europeus'), 'Europa');
  assert.equal(buscaDoLugar('União Europeia'), 'União Europeia');
  assert.equal(buscaDoLugar('América Latina'), 'América Latina');
  assert.equal(buscaDoLugar('Brasil'), 'Brasil');
});

test('withGeo usa a busca da região e mantém o nome da matéria', async () => {
  const buscas: string[] = [];
  const api = async (p: Record<string, string>) => {
    if (p.action === 'wbsearchentities') { buscas.push(p.search); return { search: [{ id: 'Q' + buscas.length, label: p.search }] }; }
    return { entities: { [p.ids]: { claims: { P625: [{ mainsnak: { datavalue: { value: { latitude: 10, longitude: 20 } } } }] } } } };
  };
  const s = buildSurface([{ component: 'Mapa', titulo: 'Onde vale', locais: [{ nome: 'Brasil' }, { nome: 'Países europeus' }] }], '');
  const out = await withGeo(s, api);
  const mapa = surfaceBlocks(out).find((b: any) => b.component === 'Mapa');
  assert.deepEqual(buscas, ['Brasil', 'Europa']);
  assert.equal(mapa.locais[1].nome, 'Países europeus');
  assert.ok(mapa.locais[1].geo);
});

test('Mapa pelo código: 2+ lugares além do Brasil viram Mapa depois do parágrafo do 2º', () => {
  const html = '<p>A CMA do Reino Unido ordenou que a Meta mantenha IAs no WhatsApp.</p><p>Vale também para os demais países europeus e para a África do Sul. No Brasil, nada muda. O peru assado.</p>';
  const nomes = lugaresDoTexto(['O Reino Unido e os EUA.', 'Estados Unidos, África do Sul e o peru.']).map((l) => l.nome);
  assert.deepEqual(nomes, ['Reino Unido', 'EUA', 'África do Sul']);
  const s = buildSurface([{ component: 'Destaques', itens: ['a', 'b'] }]);
  const mapa = surfaceBlocks(withMapaDoTexto(s, html)).find((b: { component: string }) => b.component === 'Mapa') as { locais: Array<{ nome: string }>; apos: number };
  assert.deepEqual(mapa.locais.map((l: { nome: string }) => l.nome), ['Reino Unido', 'demais países europeus', 'África do Sul', 'Brasil']);
  assert.equal(mapa.apos, 2);
  assert.equal(buscaDoLugar('demais países europeus'), 'Europa');
});

test('Mapa pelo código: só Brasil + 1 lugar, ou Mapa já proposto, não muda nada', () => {
  const s = buildSurface([{ component: 'Destaques', itens: ['a', 'b'] }]);
  assert.equal(withMapaDoTexto(s, '<p>Chega ao Brasil e ao Japão em março.</p>'), s);
  const comMapa = buildSurface([{ component: 'Mapa', locais: [{ nome: 'Tóquio' }, { nome: 'Osaka' }] }, { component: 'Destaques', itens: ['a', 'b'] }]);
  assert.equal(withMapaDoTexto(comMapa, '<p>Reino Unido, França e Japão.</p>'), comMapa);
});
