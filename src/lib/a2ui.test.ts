import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, withSurface, splitContent, stripSurface, youtubeIds, CATALOG_ID, CATALOG_V1, surfaceBlocks } from '../../scripts/a2ui.mjs';

const source = 'Hollow Knight Silksong chega em 4 de setembro para PS5, Switch e PC. Team Cherry confirmou 40 chefes e preço de R$ 99,90.';

test('monta superfície A2UI v1.0 e descarta fatos fora da fonte', () => {
  const s: any = buildSurface([
    { component: 'FichaJogo', nome: 'Hollow Knight Silksong', plataformas: ['PS5', 'Xbox'], desenvolvedora: 'Team Cherry', publicadora: 'Inventada' },
    { component: 'Numeros', itens: [{ valor: '40', rotulo: 'chefes' }, { valor: 'R$ 99,90', rotulo: 'preço' }, { valor: '12', rotulo: 'inventado' }] },
    { component: 'Script', x: 1 },
  ], source);
  assert.equal(s.version, '1.0');
  assert.equal(s.createSurface.catalogId, CATALOG_ID);
  const [root, ficha, nums] = s.createSurface.components;
  assert.deepEqual(root, { id: 'root', component: 'Column', children: ['b1', 'b2'] });
  assert.deepEqual(ficha.plataformas, ['PS5']);
  assert.equal(ficha.publicadora, undefined);
  assert.equal(nums.itens.length, 2);
});

test('ficha de jogo que não está na fonte é descartada', () => {
  assert.equal(buildSurface([{ component: 'FichaJogo', nome: 'Jogo Inventado', desenvolvedora: 'Team Cherry' }], source), null);
});

test('content guarda a superfície no começo e o site lê de volta', () => {
  const s = buildSurface([{ component: 'Destaques', itens: ['<b>um</b>', 'dois'] }]);
  const content = withSurface('<p>texto</p><p><em>Imagem: x</em></p>', s);
  assert.match(content, /^<!--a2ui:[A-Za-z0-9_-]+--><p>texto/);
  const { html, blocks } = splitContent(content);
  assert.equal(html, '<p>texto</p><p><em>Imagem: x</em></p>');
  assert.deepEqual(blocks, [{ component: 'Destaques', titulo: 'Em resumo', itens: ['um', 'dois'] }]);
  assert.equal(stripSurface(withSurface(content, s)), html);
});

test('marcador corrompido ou de outro catálogo não renderiza nada', () => {
  assert.deepEqual(splitContent('<!--a2ui:@@@--><p>x</p>').blocks, []);
  const other = Buffer.from(JSON.stringify({ version: '1.0', createSurface: { catalogId: 'x', components: [] } })).toString('base64url');
  assert.deepEqual(splitContent(`<!--a2ui:${other}--><p>x</p>`), { html: '<p>x</p>', blocks: [] });
});

test('trailer exige id válido e youtubeIds acha vídeos da fonte', () => {
  assert.equal(buildSurface([{ component: 'Trailer', videoId: 'javascript:x' }]), null);
  assert.deepEqual(youtubeIds('<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe> https://youtu.be/abcdefghijk'), ['dQw4w9WgXcQ', 'abcdefghijk']);
});

test('youtubeIds acha vídeo em JSON escapado, miniatura e player lite', () => {
  assert.deepEqual(
    youtubeIds('{"u":"https:\\/\\/www.youtube.com\\/embed\\/AAAAAAAAAAA"} <img src="https://i.ytimg.com/vi/BBBBBBBBBBB/hq.jpg"> <lite-youtube videoid="CCCCCCCCCCC">'),
    ['AAAAAAAAAAA', 'BBBBBBBBBBB', 'CCCCCCCCCCC'],
  );
});

const multi = 'Em 2026 a Embracer demitiu 1.400 pessoas, a EA cortou 670 vagas e a Ubisoft fechou 3 estúdios e demitiu 12,5% da equipe.';

test('Barras aceita só valores que estão na fonte', () => {
  const s: any = buildSurface([{ component: 'Barras', titulo: 'Demissões em 2026', unidade: 'pessoas', itens: [
    { rotulo: 'Embracer', valor: 1400 }, { rotulo: 'EA', valor: 670 }, { rotulo: 'Inventada', valor: 999 },
  ] }], multi);
  const b = s.createSurface.components[1];
  assert.equal(b.component, 'Barras');
  assert.deepEqual(b.itens.map((i: any) => i.rotulo), ['Embracer', 'EA']);
});

test('Barras com um item só é descartada; aceita decimal com vírgula na fonte', () => {
  assert.equal(buildSurface([{ component: 'Barras', itens: [{ rotulo: 'EA', valor: 670 }] }], multi), null);
  const s: any = buildSurface([{ component: 'Barras', itens: [{ rotulo: 'Ubisoft', valor: 12.5 }, { rotulo: 'EA', valor: 670 }] }], multi);
  assert.equal(s.createSurface.components[1].itens.length, 2);
});

test('Tabela valida colunas, linhas e números da fonte', () => {
  const s: any = buildSurface([{ component: 'Tabela', titulo: 'Cortes', colunas: ['Publisher', 'Corte'], linhas: [
    ['Embracer', '1.400 pessoas'], ['EA', '670 vagas'], ['Falsa', '5.000 vagas'], ['Torta'],
  ] }], multi);
  assert.deepEqual(s.createSurface.components[1].linhas, [['Embracer', '1.400 pessoas'], ['EA', '670 vagas']]);
});

test('apos é guardado e sobrevive à leitura do banco', () => {
  const s = buildSurface([{ component: 'Destaques', apos: 2, itens: ['um', 'dois'] }, { component: 'Numeros', apos: 99, itens: [{ valor: '670', rotulo: 'a' }, { valor: '1.400', rotulo: 'b' }] }], multi);
  const { blocks } = splitContent(withSurface('<p>x</p>', s));
  assert.equal(blocks[0].apos, 2);
  assert.equal(blocks[1].apos, undefined);
});

const filme = 'Duna: Parte Três estreia em 17 de dezembro de 2026 nos cinemas. Direção de Denis Villeneuve, com Timothée Chalamet como Paul e Zendaya como Chani. Em 2021 saiu o primeiro filme e em 2024 a Parte Dois. The Last of Us tem 2 temporadas e 16 episódios na HBO Max.';

test('v2: posição vai em @metadata e superfície v1 antiga continua lendo', () => {
  const s: any = buildSurface([{ component: 'Destaques', apos: 1, itens: ['a', 'b'] }]);
  assert.equal(s.createSurface.catalogId, CATALOG_ID);
  assert.deepEqual(s.createSurface.components[1]['@metadata'], { apos: 1 });
  assert.equal(splitContent(withSurface('<p>x</p>', s)).blocks[0].apos, 1);
  const v1 = { version: '1.0', createSurface: { surfaceId: 'materia', catalogId: CATALOG_V1, components: [
    { id: 'root', component: 'Column', children: ['b1', 'b2'] },
    { id: 'b1', component: 'Destaques', apos: 2, itens: ['a', 'b'] },
    { id: 'b2', component: 'Elenco', pessoas: [{ nome: 'A' }, { nome: 'B' }] },
  ] } };
  const blocks = surfaceBlocks(v1);
  assert.deepEqual(blocks.map((b: any) => b.component), ['Destaques']);
  assert.equal(blocks[0].apos, 2);
});

test('FichaTitulo e Elenco só com fatos da fonte', () => {
  const s: any = buildSurface([
    { component: 'FichaTitulo', nome: 'Duna: Parte Três', tipo: 'filme', estreia: '17 de dezembro de 2026', onde: 'cinemas', direcao: 'Denis Villeneuve', genero: 'Inventado' },
    { component: 'Elenco', pessoas: [{ nome: 'Timothée Chalamet', papel: 'Paul' }, { nome: 'Zendaya', papel: 'Chani' }, { nome: 'Fulano', papel: 'X' }] },
  ], filme);
  const [, ficha, elenco] = s.createSurface.components;
  assert.equal(ficha.genero, undefined);
  assert.equal(ficha.direcao, 'Denis Villeneuve');
  assert.deepEqual(elenco.pessoas.map((p: any) => p.nome), ['Timothée Chalamet', 'Zendaya']);
});

test('Cronologia e Calendario exigem datas da fonte', () => {
  const s: any = buildSurface([
    { component: 'Cronologia', eventos: [{ data: '2021', texto: 'Primeiro filme' }, { data: '2024', texto: 'Parte Dois' }, { data: '2019', texto: 'inventado' }] },
    { component: 'Calendario', itens: [{ nome: 'Duna: Parte Três', data: '17 de dezembro de 2026', onde: ['cinemas'] }, { nome: 'The Last of Us', data: '2026' }, { nome: 'Falso', data: '2030' }] },
  ], filme);
  // The Last of Us não tem 2026 na frase dele: com um item só, o calendário cai.
  const comps = s.createSurface.components;
  assert.equal(comps[1].eventos.length, 2);
  assert.equal(comps.length, 2);
  const cal: any = buildSurface([{ component: 'Calendario', itens: [{ nome: 'Pragmata', data: '24 de abril' }, { nome: 'Resident Evil Requiem', data: '27 de fevereiro' }, { nome: 'Pragmata', data: '27 de fevereiro' }] }],
    'Resident Evil Requiem sai em 27 de fevereiro e Pragmata chega em 24 de abril.');
  assert.deepEqual(cal.createSurface.components[1].itens.map((i: any) => `${i.nome} ${i.data}`), ['Pragmata 24 de abril', 'Resident Evil Requiem 27 de fevereiro']);
});

const pubs = 'Em 2026 a Embracer demitiu 1.400 pessoas e fechou 9 estúdios, a EA cortou 670 vagas e fechou 2 estúdios.';

test('#52: valor trocado entre entidades é rejeitado e a evidência fica gravada', () => {
  const s: any = buildSurface([{ component: 'Barras', unidade: 'pessoas', itens: [{ rotulo: 'Embracer', valor: 670 }, { rotulo: 'EA', valor: 1400 }] }], pubs);
  assert.equal(s, null);
  const ok: any = buildSurface([{ component: 'Tabela', colunas: ['Publisher', 'Cortes', 'Estúdios'], linhas: [['Embracer', '1.400', '9'], ['EA', '670', '2'], ['EA', '670', '9']] }], pubs);
  const t = ok.createSurface.components[1];
  assert.deepEqual(t.linhas, [['Embracer', '1.400', '9'], ['EA', '670', '2']]);
  assert.ok(t['@metadata'].evidencias.length >= 1);
  assert.equal(splitContent(withSurface('', ok)).blocks[0].evidencias.length, t['@metadata'].evidencias.length);
});

test('#52: unidade e qualificador do número têm que bater com a fonte', () => {
  const s: any = buildSurface([{ component: 'Numeros', itens: [{ valor: '1.400 pessoas', rotulo: 'demitidas' }, { valor: '670 milhões', rotulo: 'x' }, { valor: '9 estúdios', rotulo: 'fechados' }] }], pubs);
  assert.deepEqual(s.createSurface.components[1].itens.map((i: any) => i.valor), ['1.400 pessoas', '9 estúdios']);
  const b: any = buildSurface([{ component: 'Barras', unidade: 'milhões', itens: [{ rotulo: 'Embracer', valor: 1400 }, { rotulo: 'EA', valor: 670 }] }], pubs);
  assert.equal(b.createSurface.components[1].unidade, '');
});

test('#52: papel do elenco só se estiver junto do nome na fonte', () => {
  const s: any = buildSurface([{ component: 'Elenco', pessoas: [{ nome: 'Zendaya', papel: 'Paul' }, { nome: 'Timothée Chalamet', papel: 'Paul' }] }], filme);
  assert.deepEqual(s.createSurface.components[1].pessoas, [{ nome: 'Zendaya' }, { nome: 'Timothée Chalamet', papel: 'Paul' }]);
});

test('Galeria só com https de host conhecido, crédito e licença', () => {
  const ok = { url: 'https://upload.wikimedia.org/a.jpg', alt: 'a', credito: 'Fulano', licenca: 'CC BY 4.0' };
  const s: any = buildSurface([{ component: 'Galeria', imagens: [ok, { ...ok, url: 'https://image.tmdb.org/t/p/w780/b.jpg' }, { ...ok, url: 'http://upload.wikimedia.org/c.jpg' }, { ...ok, url: 'https://evil.example/d.jpg' }, { ...ok, licenca: '' }] }]);
  assert.equal(s.createSurface.components[1].imagens.length, 2);
});

test('#53: Quiz só com resposta certa que está na fonte', () => {
  const s: any = buildSurface([{ component: 'Quiz', perguntas: [
    { pergunta: 'Quem dirige o filme?', opcoes: ['Denis Villeneuve', 'Fulano'], correta: 0, explicacao: 'Ele dirigiu os dois anteriores.' },
    { pergunta: 'Inventada?', opcoes: ['Beltrano', 'Ciclano'], correta: 1 },
    { pergunta: 'Índice ruim', opcoes: ['Denis Villeneuve', 'X'], correta: 5 },
  ] }], filme);
  const q = s.createSurface.components[1];
  assert.equal(q.perguntas.length, 1);
  assert.equal(q.titulo, 'Teste rápido');
  assert.equal(splitContent(withSurface('', s)).blocks[0].perguntas[0].correta, 0);
});

test('#53: Enquete com 2 a 4 opções, texto puro', () => {
  const s: any = buildSurface([{ component: 'Enquete', pergunta: '<b>Vai ver</b> no cinema?', opcoes: ['Sim', 'Não', 'Sim'] }], filme);
  const e = s.createSurface.components[1];
  assert.equal(e.pergunta, 'Vai ver no cinema?');
  assert.deepEqual(e.opcoes, ['Sim', 'Não']);
  assert.equal(buildSurface([{ component: 'Enquete', pergunta: 'x', opcoes: ['só uma'] }], filme), null);
});
