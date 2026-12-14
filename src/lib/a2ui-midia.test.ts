import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, surfaceBlocks, withImages, aplicarImagens, splitContent, withSurface, surfaceText, leaves, equivalentes } from '../../scripts/a2ui.mjs';
import { planBlocks } from '../../scripts/visual-plan.mjs';
import { selectComponents } from '../../scripts/prompts.mjs';
import { editContent } from '../../scripts/editorial.mjs';

// #199 mídia interativa: ImagemAnotada, ComparacaoImagens, Camadas, Storyboard.
const src = 'Resident Evil 4 Remake refaz o original de 2005 com gráficos novos. No remake, Leon tem jaqueta de couro e lanterna no ombro. '
  + 'A vila ganhou neblina densa e iluminação dinâmica. O trailer mostra Leon chegando à vila aos 0:12, '
  + 'o ataque dos aldeões aos 0:45 e Ashley sendo resgatada no fim, aos 1:30. A versão de PS5 roda a 60 fps e a de PS4 a 30 fps.';
const ped = (entidade: string, extra: Record<string, string> = {}) => ({ pedido: { entidade, tipo: 'game', enquadramento: 'scene', alt: `Cena de ${entidade}`, ...extra } });
const asset = (nome: string, w = 1920, h = 1080) => ({ url: `https://img.popcrash.com.br/v/${nome}.webp`, width: w, height: h, credit: 'Capcom', license: 'press kit', rights: 'press_kit', sourcePage: 'https://www.residentevil.com/4/' });

const anotada = { component: 'ImagemAnotada', titulo: 'O novo Leon', figura: ped('Resident Evil 4 Remake'), pontos: [
  { rotulo: 'jaqueta de couro', texto: 'Leon aparece no remake com jaqueta de couro', x: 0.3, y: 0.4 },
  { rotulo: 'lanterna', texto: 'Lanterna presa no ombro de Leon no remake' },
  { rotulo: 'espada laser', texto: 'Leon usa uma espada laser' },
] };
const comparacao = { component: 'ComparacaoImagens', titulo: 'Antes e depois', camadas: [
  { rotulo: 'original de 2005', figura: ped('Resident Evil 4', { versao: '2005' }) },
  { rotulo: 'remake', figura: ped('Resident Evil 4 Remake', { enquadramento: 'keyart' }) },
], legenda: 'A vila ganhou neblina densa e iluminação dinâmica' };
const story = { component: 'Storyboard', obra: 'trailer', quadros: [
  { legenda: 'Leon chega à vila no começo do trailer', tempo: '0:12' },
  { legenda: 'Aldeões atacam Leon na vila', tempo: '0:45', figura: ped('Resident Evil 4 Remake') },
  { legenda: 'Ashley é resgatada no fim do trailer', tempo: '1:30' },
  { legenda: 'Leon pilota um avião', tempo: '2:00' },
] };

test('#199 gravação: figura só como pedido, coordenada da IA descartada, ponto sem apoio cai', () => {
  const s = buildSurface([anotada], src)!;
  const c = s.createSurface.components[1];
  assert.equal(c.figura.pedido.entidade, 'Resident Evil 4 Remake');
  assert.equal(c.figura.url, undefined);
  assert.deepEqual(c.pontos.map((p: any) => p.rotulo), ['jaqueta de couro', 'lanterna']);
  assert.ok(c.pontos.every((p: any) => p.x === undefined && p.y === undefined));
  // Sem figura resolvida, o bloco não sai na leitura.
  assert.deepEqual(surfaceBlocks(s), []);
});

test('#199 URL escrita pela IA nunca vira figura', () => {
  const s = buildSurface([{ ...anotada, figura: { url: asset('x').url, alt: 'x', credito: 'x', licenca: 'x' } }], src);
  assert.equal(s, null);
});

test('#199 resolve figuras (biblioteca/agente) e lê de volta com crédito e dimensões', async () => {
  const s = buildSurface([anotada, comparacao], src)!;
  const pedidos: any[] = [];
  const r = await withImages(s, async (req: any) => { pedidos.push(req); return asset(req.entity.version ? 're4-2005' : 're4-remake'); });
  // Mesmo pedido em dois blocos resolve uma vez; versão vai para o pedido visual; enquadramento igual nas camadas.
  assert.equal(pedidos.length, 2);
  assert.ok(pedidos.some((p) => p.entity.version === '2005'));
  // A 2ª camada pediu keyart; o código força o enquadramento da 1ª (equivalência no pedido).
  assert.ok(pedidos.every((p) => p.framing === 'scene'));
  const blocks = splitContent(withSurface('<p>x</p>', r)).blocks;
  assert.deepEqual(blocks.map((b: any) => b.component), ['ImagemAnotada', 'ComparacaoImagens']);
  assert.equal(blocks[0].figura.credito, 'Capcom');
  assert.equal(blocks[0].figura.width, 1920);
  assert.deepEqual(blocks[1].camadas.map((k: any) => k.rotulo), ['original de 2005', 'remake']);
  assert.match(surfaceText(r), /neblina/);
});

const tipos = (s: any) => s.createSurface.components.filter((c: any) => c.id !== 'root').map((c: any) => c.component);

test('#199 imagens boas mas não equivalentes (proporção) viram Galeria com o rótulo no alt', () => {
  const s = buildSurface([comparacao], src)!;
  assert.deepEqual(tipos(s), ['ComparacaoImagens'], 'pedido gravado antes de resolver');
  const torta = aplicarImagens(s, (p: any) => (p.versao ? asset('a', 1920, 1080) : asset('b', 1080, 1350)));
  assert.deepEqual(tipos(torta), ['Galeria']);
  const [g] = surfaceBlocks(torta);
  assert.equal(g.imagens.length, 2);
  assert.match(g.imagens[0].alt, /original de 2005/);
  assert.equal(equivalentes([{ url: 'a', width: 1600, height: 900 }, { url: 'b', width: 1920, height: 1080 }]), true);
  assert.equal(equivalentes([{ url: 'a', width: 0, height: 0 }, { url: 'b', width: 1920, height: 1080 }]), false, 'sem dimensão não garante');
});

test('#199 só uma imagem resolvida: a comparação sai da superfície (nem Galeria de 1)', () => {
  const s = buildSurface([comparacao], src)!;
  const uma = aplicarImagens(s, (p: any) => (p.versao ? asset('a') : null));
  assert.deepEqual(tipos(uma), []);
  assert.deepEqual(uma.createSurface.components[0].children, [], 'root sem o id removido');
});

test('#199 mesma imagem nos dois lados: duplicata cai e a comparação sai', () => {
  const s = buildSurface([comparacao], src)!;
  const pedidos: any[] = [];
  const iguais = aplicarImagens(s, (p: any) => { pedidos.push(p); return asset('a'); });
  assert.equal(pedidos.length, 2, 'as duas camadas foram resolvidas');
  assert.deepEqual(tipos(iguais), []);
});

test('#199 coordenada fora de 0..1, negativa ou não numérica não vale', () => {
  const s = aplicarImagens(buildSurface([anotada], src)!, () => asset('re4'));
  for (const [x, y] of [[-0.1, 0.5], [0.5, 1.01], ['0.5', 0.5], [NaN, 0.2]]) {
    const comps = s.createSurface.components.map((c: any) => (c.component === 'ImagemAnotada' ? { ...c, pontos: c.pontos.map((p: any) => ({ ...p, x, y })) } : c));
    const [b] = surfaceBlocks({ ...s, createSurface: { ...s.createSurface, components: comps } });
    assert.ok(b.pontos.every((p: any) => p.x === undefined && p.y === undefined), `${x},${y}`);
  }
});

test('#199 Storyboard: minutagem só da frase que sustenta; videoId só do Trailer (código)', () => {
  const s = buildSurface([story, { component: 'Trailer', videoId: 'abcdefghijk', titulo: 'Trailer' }], src)!;
  const c = s.createSurface.components.find((x: any) => x.component === 'Storyboard');
  assert.equal(c.quadros.length, 3);
  assert.deepEqual(c.quadros.map((q: any) => q.tempo), ['0:12', '0:45', '1:30']);
  assert.equal(c.videoId, undefined);
  const r = aplicarImagens(s, () => asset('re4'));
  const b = surfaceBlocks(r).find((x: any) => x.component === 'Storyboard');
  assert.equal(b.videoId, 'abcdefghijk');
  assert.equal(b.quadros[1].figura.url, asset('re4').url);
  assert.equal(b.quadros[0].figura, undefined, 'quadro sem figura fica só com texto');
  // IA não injeta videoId.
  const fake = buildSurface([{ ...story, videoId: 'zzzzzzzzzzz' }], src)!;
  assert.equal(fake.createSurface.components[1].videoId, undefined);
});

test('#199 Camadas: 2 a 4, rótulo citado, dentro de Abas e de Secao (composição)', () => {
  const cam = { component: 'Camadas', titulo: 'PS5 x PS4', camadas: [
    { rotulo: 'PS5', descricao: 'A versão de PS5 roda a 60 fps', figura: ped('Resident Evil 4 Remake', { versao: 'PS5' }) },
    { rotulo: 'PS4', descricao: 'Na PS4 roda a 30 fps', figura: ped('Resident Evil 4 Remake', { versao: 'PS4' }) },
    { rotulo: 'Xbox One', figura: ped('Resident Evil 4 Remake') },
  ] };
  const abas = { component: 'Abas', titulo: 'Sobre RE4', filhos: [cam, anotada] };
  const s = buildSurface([abas], src)!;
  const r = aplicarImagens(s, (p: any) => asset(`re4-${p.versao || 'x'}`));
  const [b] = surfaceBlocks(r);
  assert.equal(b.component, 'Abas');
  assert.deepEqual(b.filhos.map((f: any) => f.component), ['Camadas', 'ImagemAnotada']);
  assert.deepEqual(b.filhos[0].camadas.map((k: any) => k.rotulo), ['PS5', 'PS4']);
  const secao = buildSurface([{ component: 'Secao', layout: 'lista', filhos: [comparacao, { component: 'Comparacao', esquerda: { rotulo: 'PS5', itens: ['60 fps'] }, direita: { rotulo: 'PS4', itens: ['30 fps'] } }] }], src)!;
  const lida = surfaceBlocks(aplicarImagens(secao, (p: any) => asset(p.versao ? 'a' : 'b')));
  assert.deepEqual(leaves(lida).map((x: any) => x.component), ['ComparacaoImagens', 'Comparacao']);
});

test('#199 coordenada gravada pelo código/admin vale na leitura, normalizada e limitada a 0..1', () => {
  const s = aplicarImagens(buildSurface([anotada], src)!, () => asset('re4'));
  const comps = s.createSurface.components.map((c: any) => (c.component === 'ImagemAnotada'
    ? { ...c, pontos: [{ ...c.pontos[0], x: 0.123456, y: 0.5 }, { ...c.pontos[1], x: 1.5, y: 0.2 }] } : c));
  const [b] = surfaceBlocks({ ...s, createSurface: { ...s.createSurface, components: comps } });
  assert.deepEqual([b.pontos[0].x, b.pontos[0].y], [0.1235, 0.5]);
  assert.equal(b.pontos[1].x, undefined);
});

test('#199 /admin grava coordenadas dos pontos pelo editor de blocos', () => {
  const s = aplicarImagens(buildSurface([anotada], src)!, () => asset('re4'));
  const content = withSurface('<p>a</p><p>b</p>', s);
  const out = editContent(content, { type: 'pontos', index: 0, value: JSON.stringify([{ x: 0.25, y: 0.75 }, null]) });
  const [b] = splitContent(out).blocks;
  assert.deepEqual([b.pontos[0].x, b.pontos[0].y], [0.25, 0.75]);
  assert.equal(b.pontos[1].x, undefined);
  assert.throws(() => editContent(content, { type: 'pontos', index: 0, value: 'x' }));
});

test('#199 motor: gatilhos no prompt e composição automática imagem + dado', () => {
  const nomes = selectComponents({ niche: 'games', text: src, mode: 'dinamico' });
  for (const n of ['ImagemAnotada', 'ComparacaoImagens', 'Camadas', 'Storyboard']) assert.ok(nomes.includes(n), n);
  const fria = selectComponents({ niche: 'games', text: 'A empresa demitiu 300 pessoas em 2025 e 200 em 2024.', mode: 'dinamico' });
  assert.ok(!fria.includes('ComparacaoImagens') && !fria.includes('Storyboard'));
  const cmp = { component: 'Comparacao', titulo: 'O que mudou', esquerda: { rotulo: 'original de 2005', itens: ['gráficos antigos'] }, direita: { rotulo: 'remake', itens: ['neblina densa'] } };
  const plano = planBlocks([comparacao, cmp], { niche: 'games' });
  assert.equal(plano.length, 1);
  assert.equal(plano[0].component, 'Secao');
  assert.deepEqual(plano[0].filhos.map((f: any) => f.component), ['ComparacaoImagens', 'Comparacao']);
});
