import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGO_ADMIN, fotosDosBlocos, editBlocks, editContent, editorialChecks, exemploBloco, provenance } from '../../scripts/editorial.mjs';
import { buildSurface, splitContent, withSurface } from '../../scripts/a2ui.mjs';

const FONTE = 'A Embracer demitiu 1.400 pessoas e a EA cortou 670 vagas.';
const barras = { component: 'Barras', titulo: 'Demissões', itens: [{ rotulo: 'Embracer', valor: 1400 }, { rotulo: 'EA', valor: 670 }] };
const destaques = { component: 'Destaques', titulo: 'Resumo', itens: ['um', 'dois'] };
const texto = '<p>um</p><p>dois</p><p>três</p><p>quatro</p>';

function materia(blocks: any[], source = FONTE) {
  return withSurface(texto, buildSurface(blocks, source));
}

test('proveniência separa código, evidência e ilustração', () => {
  assert.equal(provenance({ component: 'Trailer' }).kind, 'codigo');
  assert.equal(provenance({ component: 'Barras', evidencias: ['x'] }).kind, 'evidencia');
  assert.equal(provenance({ component: 'Destaques' }).kind, 'ilustracao');
});

test('subir/descer troca ordem e posição; remover tira o bloco', () => {
  const bs = [{ component: 'A', apos: 1 }, { component: 'B', apos: 3 }];
  const up = editBlocks(bs, { type: 'up', index: 1 });
  assert.deepEqual(up.map((b: any) => [b.component, b.apos]), [['B', 1], ['A', 3]]);
  assert.deepEqual(bs[0], { component: 'A', apos: 1 }, 'não muda a lista original');
  assert.deepEqual(editBlocks(bs, { type: 'up', index: 0 }).map((b: any) => b.component), ['A', 'B']);
  assert.deepEqual(editBlocks(bs, { type: 'remove', index: 0 }).map((b: any) => b.component), ['B']);
  assert.equal(editBlocks(bs, { type: 'apos', index: 0, value: 99 }, { total: 4 })[0].apos, 4);
  assert.throws(() => editBlocks(bs, { type: 'remove', index: 5 }));
  assert.throws(() => editBlocks(bs, { type: 'x', index: 0 } as any));
});

test('editar o content mantém evidências e o texto', () => {
  const content = materia([barras, destaques]);
  const antes = splitContent(content).blocks;
  assert.ok(antes[0].evidencias?.length, 'fixture tem evidência');
  const depois = splitContent(editContent(content, { type: 'down', index: 0 }));
  assert.deepEqual(depois.blocks.map((b: any) => b.component), ['Destaques', 'Barras']);
  assert.deepEqual(depois.blocks[1].evidencias, antes[0].evidencias);
  assert.equal(depois.html, texto);
  const sem = splitContent(editContent(editContent(content, { type: 'remove', index: 0 }), { type: 'remove', index: 0 }));
  assert.equal(sem.blocks.length, 0);
  assert.equal(sem.html, texto);
});

test('checagem editorial bloqueia sem capa/crédito/fonte e avisa dado sem evidência', () => {
  const ok = editorialChecks({ title: 't', excerpt: 'e', cover_url: 'https://x/a.jpg', cover_credit: 'Steam', source_url: 'https://f', content: materia([barras]) });
  assert.deepEqual(ok, { ok: true, issues: [] });
  const ruim = editorialChecks({ title: 't', cover_url: 'https://x/a.jpg', content: withSurface('<p>a</p>', buildSurface([barras])) });
  assert.equal(ruim.ok, false);
  const msgs = ruim.issues.map((i: any) => i.msg).join(' | ');
  assert.match(msgs, /Capa sem crédito/);
  assert.match(msgs, /Sem link da fonte/);
  assert.match(msgs, /Barras\) afirma dados sem evidência/);
  assert.match(msgs, /Texto curto/);
  const creditoNoTexto = editorialChecks({ title: 't', excerpt: 'e', cover_url: 'https://x', source_url: 'https://f', content: `${texto}<p><em>Imagem: Fulano / Wikimedia Commons</em></p>` });
  assert.equal(creditoNoTexto.ok, true);
});

test('estrutura editorial: intenção e seções vindas do legado', async () => {
  const { editorialStructure } = await import('../../scripts/editorial.mjs');
  const e = editorialStructure({ title: 'Trailer de X', content: materia([barras, destaques]) });
  assert.equal(e?.origem, 'legado');
  assert.equal(e?.intencao, 'trailer');
  assert.ok(e?.secoes.length);
  assert.ok(e?.secoes.flatMap((s: any) => s.blocos).includes('A2UI Barras'));
});

test('editar blocos recompõe o documento gravado com a mesma intenção', async () => {
  const { fromLegacy, withDoc, readDoc } = await import('../../scripts/article-doc.mjs');
  const legado = materia([barras, destaques]);
  const content = withDoc(legado, fromLegacy(legado, { intencao: 'analise' }));
  const out = editContent(content, { type: 'remove', index: 0 });
  const { doc, origem } = readDoc(out) as any;
  assert.equal(origem, 'documento');
  assert.equal(doc.intencao, 'analise');
  const a2ui = doc.secoes.flatMap((s: any) => s.blocos).filter((b: any) => b.tipo === 'a2ui').map((b: any) => b.bloco.component);
  assert.deepEqual(a2ui, ['Destaques']);
  assert.deepEqual(splitContent(out).blocks.map((b: any) => b.component), ['Destaques']);
  assert.equal((out.match(/<!--pcdoc:/g) || []).length, 1);
});

test('crédito no fim do texto vale mesmo com o documento gravado depois', async () => {
  const { fromLegacy, withDoc } = await import('../../scripts/article-doc.mjs');
  const legado = `${texto}<p><em>Imagem: Fulano / Wikimedia Commons</em></p>`;
  const r = editorialChecks({ title: 't', excerpt: 'e', cover_url: 'https://x', source_url: 'https://f', content: withDoc(legado, fromLegacy(legado)) });
  assert.equal(r.ok, true);
});

test('editar o texto mantém blocos, crédito e documento; texto vazio é recusado', async () => {
  const { bodyForEdit, editText } = await import('../../scripts/editorial.mjs');
  const { fromLegacy, withDoc, readDoc } = await import('../../scripts/article-doc.mjs');
  const clean = (h: string) => h.replace(/<script[\s\S]*?<\/script>/gi, '');
  const legado = `${materia([barras])}<p><em>Imagem: Fulano / Commons</em></p>`;
  const content = withDoc(legado, fromLegacy(legado, { intencao: 'analise' }));
  assert.equal(bodyForEdit(content), texto);
  const out = editText(content, '<p>novo um</p><p>novo dois</p><script>x</script>', clean);
  assert.deepEqual(splitContent(out).blocks.map((b: any) => b.component), ['Barras']);
  assert.match(out, /<p>novo um<\/p><p>novo dois<\/p><p><em>Imagem: Fulano \/ Commons<\/em><\/p><!--pcdoc:/);
  assert.doesNotMatch(out, /script/);
  const d = readDoc(out) as any;
  assert.equal(d.origem, 'documento');
  assert.equal(d.doc.intencao, 'analise');
  assert.throws(() => editText(content, '  ', clean), /vazio/);
  assert.equal(editText(texto, '<p>a</p>', clean), '<p>a</p>');
});

test('fonte e licença por bloco: carimbadas na geração e mantidas na edição', async () => {
  const { stampProvenance } = await import('../../scripts/editorial.mjs');
  const surface = stampProvenance(buildSurface([barras, destaques], FONTE), { url: 'https://fonte.example/materia' });
  const content = withSurface(texto, surface);
  const [b1, b2] = splitContent(content).blocks;
  assert.equal(b1.fonte, 'https://fonte.example/materia');
  assert.equal(b1.licenca, 'Fatos da fonte citada, reescritos pelo PopCrash');
  assert.equal(b2.licenca, 'Ilustração editorial do PopCrash');
  const depois = splitContent(editContent(content, { type: 'down', index: 0 })).blocks;
  assert.equal(depois[1].fonte, 'https://fonte.example/materia');
  assert.equal(depois[1].licenca, b1.licenca);
  // Link que não é https não é gravado.
  const http = splitContent(withSurface(texto, stampProvenance(buildSurface([barras], FONTE), { url: 'http://x.example/a' }))).blocks[0];
  assert.equal(http.fonte, undefined);
  assert.equal(stampProvenance(null, { url: 'https://x' }), null);
});

test('adicionar bloco do catálogo: entra depois do parágrafo e é validado', () => {
  const content = materia([destaques]);
  const linhas = { component: 'Linhas', titulo: 'Vendas', unidade: 'milhões', rotulos: ['2023', '2024', '2025'], series: [{ nome: 'PS5', valores: [20, 25, 30] }, { nome: 'Switch', valores: [15, 14, 12] }] };
  const { blocks } = splitContent(editContent(content, { type: 'add', value: JSON.stringify(linhas), apos: 2 }));
  const novo = blocks.find((b: any) => b.component === 'Linhas');
  assert.ok(novo);
  assert.equal(novo.apos, 2);
  assert.match(novo.licenca, /redação/);
  assert.throws(() => editContent(content, { type: 'add', value: '{nope' }), /JSON/);
  assert.throws(() => editContent(content, { type: 'add', value: '{"component":"Trailer","videoId":"x"}' }), /catálogo/);
  assert.throws(() => editContent(content, { type: 'add', value: '{"component":"Barras","itens":[]}' }), /validação/);
});

test('catálogo da redação tem exemplo para cada bloco e deixa de fora os do código', () => {
  const nomes = CATALOGO_ADMIN.map((c: any) => c.name);
  assert.ok(nomes.includes('Linhas') && nomes.includes('Premiacao'));
  assert.ok(!nomes.includes('Trailer') && !nomes.includes('Galeria') && !nomes.includes('Secao'));
  for (const c of CATALOGO_ADMIN) assert.equal(c.exemplo.component, c.name);
  assert.deepEqual(exemploBloco('Barras').itens, [{ rotulo: '', valor: 0 }]);
});

test('fotos do meio da matéria: lista e troca uma só, com crédito', () => {
  const img = (n: string) => ({ url: `https://img.popcrash.com.br/x/${n}.jpg`, alt: `foto ${n}`, credito: `Autor ${n}`, licenca: 'CC BY 4.0' });
  const content = withSurface(texto, buildSurface([
    { component: 'Ilustracao', imagem: img('a') },
    { component: 'Galeria', titulo: 'Fotos', imagens: [img('b'), img('c')] },
  ]));
  const fotos = fotosDosBlocos(splitContent(content).blocks);
  assert.deepEqual(fotos.map((f: any) => f.url.split('/').pop()), ['a.jpg', 'b.jpg', 'c.jpg']);
  const ref = fotos[2].ref;
  const nova = JSON.stringify({ ref, url: 'https://img.popcrash.com.br/admin/1-foto.jpg', credito: 'Steam', licenca: 'Divulgação' });
  const depois = fotosDosBlocos(splitContent(editContent(content, { type: 'foto', value: nova })).blocks);
  assert.equal(depois[2].url, 'https://img.popcrash.com.br/admin/1-foto.jpg');
  assert.equal(depois[2].credito, 'Steam');
  assert.equal(depois[2].alt, 'foto c');
  assert.equal(depois[1].url, fotos[1].url);
  assert.throws(() => editContent(content, { type: 'foto', value: JSON.stringify({ ref, url: 'https://evil.example/x.jpg', credito: 'x' }) }), /validação/);
  assert.throws(() => editContent(content, { type: 'foto', value: JSON.stringify({ ref, url: 'https://img.popcrash.com.br/y.jpg', credito: '' }) }), /crédito/);
  assert.throws(() => editContent(content, { type: 'foto', value: JSON.stringify({ ref: '9:0:imagem:0', url: 'https://img.popcrash.com.br/y.jpg', credito: 'x' }) }), /não encontrada/);
});

test('op pessoas põe e tira a foto de uma pessoa do Elenco (só TMDB/Commons passa)', () => {
  const fonte = 'Paolla Oliveira e Emílio Dantas estão no elenco.';
  const elenco = { component: 'Elenco', titulo: 'Elenco', pessoas: [{ nome: 'Paolla Oliveira' }, { nome: 'Emílio Dantas' }] };
  const content = withSurface(texto, buildSurface([elenco], fonte));
  const foto = { url: 'https://image.tmdb.org/t/p/w185/abc.jpg', credito: 'TMDB', pagina: 'https://www.themoviedb.org/person/42' };
  const com = editContent(content, { type: 'pessoas', index: 0, value: JSON.stringify([{ k: 1, foto }]) });
  const pessoas = splitContent(com).blocks[0].pessoas;
  assert.equal(pessoas[1].foto.url, foto.url);
  assert.equal(pessoas[0].foto, undefined);
  const sem = editContent(com, { type: 'pessoas', index: 0, value: JSON.stringify([{ k: 1, foto: null }]) });
  assert.equal(splitContent(sem).blocks[0].pessoas[1].foto, undefined);
  const fora = JSON.stringify([{ k: 0, foto: { url: 'https://img.popcrash.com.br/x.jpg', credito: 'eu', pagina: 'https://exemplo.com' } }]);
  assert.throws(() => editContent(content, { type: 'pessoas', index: 0, value: fora }), /não passou na validação/);
  assert.throws(() => editContent(content, { type: 'pessoas', index: 0, value: JSON.stringify([{ k: 9, foto }]) }), /pessoa não encontrada/);
});
<<<<<<< HEAD

test('lugar vazio de imagem: lista e põe foto (slot do bloco e camada da comparação)', () => {
  const fig = (n: string) => ({ url: `https://img.popcrash.com.br/x/${n}.jpg`, alt: n, credito: n, licenca: 'CC BY 4.0', width: 1200, height: 630 });
  const fonte = 'Maria Silva disse que o jogo vai sair em março.';
  const content = withSurface(texto, buildSurface([
    { component: 'Citacao', texto: 'o jogo vai sair em março', autor: 'Maria Silva' },
  ], fonte));
  const comp = withSurface(texto, buildSurface([{ component: 'ComparacaoImagens', titulo: 'Antes e depois', camadas: [{ rotulo: 'Antes', figura: fig('a') }, { rotulo: 'Depois', figura: fig('b') }] }]));
  assert.equal(fotosDosBlocos(splitContent(comp).blocks).filter((f: any) => f.ref.includes(':camadas:')).length, 2);
  const blocks = splitContent(content).blocks;
  assert.equal(blocks[0].component, 'Citacao');
  assert.equal(fotosDosBlocos(blocks).length, 0);
  const [vazio] = fotosDosBlocos(blocks, { vazios: true });
  assert.equal(vazio.vazio, true);
  const nova = JSON.stringify({ ref: vazio.ref, url: 'https://img.popcrash.com.br/admin/1-foto.jpg', credito: 'Steam', licenca: 'Divulgação', width: 1200, height: 630 });
  const [posta] = fotosDosBlocos(splitContent(editContent(content, { type: 'foto', value: nova })).blocks);
  assert.equal(posta.url, 'https://img.popcrash.com.br/admin/1-foto.jpg');
  assert.ok(posta.alt);
});
=======
>>>>>>> origin/master
