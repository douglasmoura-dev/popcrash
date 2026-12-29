import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkarRelacionadas, fontePrimaria, comFontePrimaria, contextoPrompt, pendenciasEditoriais, anchorOpen } from './padrao-editorial.mjs';
import { decide, parseJudge } from './approve-agent.mjs';
import { inline } from './article-doc.mjs';

const rel = [{ slug: 'gta-6-adiado', title: 'GTA 6 adiado', excerpt: 'x' }, { slug: 'gta-5-vendas', title: 'GTA 5', excerpt: 'y' }];

test('[[N|âncora]] vira link interno só para matéria do contexto', () => {
  assert.equal(linkarRelacionadas('<p>Como no [[1|adiamento anterior]], o jogo.</p>', rel), '<p>Como no <a href="/posts/gta-6-adiado">adiamento anterior</a>, o jogo.</p>');
  assert.equal(linkarRelacionadas('<p>Ver [[7|outra]] e [[x]]</p>', rel), '<p>Ver outra e x</p>');
  // mesma matéria só uma vez
  assert.equal(linkarRelacionadas('[[1|a]] [[1|b]]', rel), '<a href="/posts/gta-6-adiado">a</a> b');
  assert.equal(linkarRelacionadas('[[1|a]]', [{ slug: '../x' }]), 'a');
});

test('fonte primária: só https de host oficial, fora o site da fonte', () => {
  const html = '<p><a href="https://twitter.com/x">t</a> <a href="http://blog.playstation.com/a">h</a> <a href="https://blog.playstation.com/2026/12/18/x/?a=1&amp;b=2">PS Blog</a></p>';
  assert.equal(fontePrimaria(html, 'https://www.theenemy.com.br/x'), 'https://blog.playstation.com/2026/12/18/x/?a=1&b=2');
  assert.equal(fontePrimaria('<a href="https://news.xbox.com/x">x</a>', 'https://news.xbox.com/y'), null);
  assert.equal(fontePrimaria('<a href="https://evilplaystation.com/x">x</a>', ''), null);
  assert.equal(comFontePrimaria('<p>a</p>', 'https://news.xbox.com/a?b=1&c="2"'), '<p>a</p><p>Fonte primária: <a href="https://news.xbox.com/a?b=1&amp;c=&quot;2&quot;">news.xbox.com</a></p>');
  assert.equal(comFontePrimaria('<p>a</p>', 'https://evil.com'), '<p>a</p>');
});

test('contexto do prompt é texto puro numerado', () => {
  const p = contextoPrompt([{ title: '<b>GTA</b> [[x]]', excerpt: 'ok', created_at: '2026-12-01T00:00:00Z' }]);
  assert.match(p, /\[1\] 2026-12-01 GTA x: ok/);
  assert.equal(contextoPrompt([]), '');
});

test('links no inline do documento: só href permitido', () => {
  assert.equal(inline('ver <a href="/posts/abc-1" onclick="x">isto</a>'), 'ver <a href="/posts/abc-1">isto</a>');
  assert.equal(inline('ver <a href="javascript:x">isto</a>'), 'ver isto</a>');
  assert.equal(anchorOpen('<a href="https://x.com/a b">'), null);
});

test('padrão editorial: publica sem pendência, segura com pendência', () => {
  const post = { title: 'GTA 6 ganha trailer novo com data de lançamento', cover_url: 'https://img/x.jpg', source_url: 'https://f', content: '<p>' + 'a'.repeat(700) + '</p>' };
  assert.deepEqual(pendenciasEditoriais(post), []);
  assert.deepEqual(pendenciasEditoriais({ ...post, cover_url: '' }), ['capa sem foto real']);
  const pend = { decisao: 'pendente', valido: true, confianca: 0.5 };
  assert.equal(decide(pend, { genericCover: false }), 'approve');
  assert.equal(decide(pend, { genericCover: false, pendencias: ['capa sem foto real'] }), 'keep');
  assert.equal(decide({ decisao: 'reprovar', valido: true, confianca: 0.6 }, { genericCover: false }), 'keep');
  assert.equal(decide(parseJudge('lixo'), { genericCover: false }), 'keep');
  assert.equal(decide(pend, { genericCover: false, injected: true }), 'keep');
});

test('encurtarTitulo: título no tamanho volta igual; longo usa a IA validada; IA ruim cai no corte', async () => {
  const { encurtarTitulo, tituloValido, tituloCortado } = await import('./padrao-editorial.mjs');
  const ok = 'GTA 6 ganha trailer novo com data de lançamento';
  assert.equal(await encurtarTitulo(ok, async () => 'x'), ok);
  const longo = 'Elizabeth Holmes usa documentário da A24 em nova tentativa de anular condenação por fraude';
  assert.equal(await encurtarTitulo(longo, async () => '"Elizabeth Holmes usa documentário da A24 contra condenação."'),
    'Elizabeth Holmes usa documentário da A24 contra condenação');
  // Reescrita livre com vocabulário do original mas outro começo: recusa (pr-reviewer 331).
  assert.equal(tituloValido('Documentário da A24 vira arma de Elizabeth Holmes contra condenação', longo), null);
  // Mais de 1 palavra nova de 4+ letras: recusa.
  assert.equal(tituloValido('Elizabeth Holmes processa Netflix após escândalo bilionário', longo), null);
  // IA trocou o assunto: recusa; sem ":" que sirva, fica null (vira pendência).
  assert.equal(tituloValido('Netflix anuncia série nova com elenco brasileiro', longo), null);
  assert.equal(await encurtarTitulo(longo, async () => 'Netflix anuncia série nova com elenco brasileiro'), null);
  const comDoisPontos = 'Fire Emblem Fortune\'s Weave ganha DLC nova: segunda onda do Expansion Pass traz três deuses recrutáveis';
  assert.equal(tituloCortado(comDoisPontos), 'Fire Emblem Fortune\'s Weave ganha DLC nova');
  assert.equal(await encurtarTitulo(comDoisPontos, async () => { throw new Error('429'); }), 'Fire Emblem Fortune\'s Weave ganha DLC nova');
  assert.equal(tituloCortado('Anthropic abre catálogo de conjecturas biológicas e oferece até US$ 100 milhões para cientistas testarem'),
    'Anthropic abre catálogo de conjecturas biológicas');
  assert.equal(tituloValido('<b>Elizabeth Holmes</b> usa documentário da A24 hoje', longo), null);
});

test('título encurtado não fica pela metade (posts 1198 e 1201)', async () => {
  const { tituloCortado, tituloValido } = await import('./padrao-editorial.mjs');
  const marvel = 'Marvel confirma onde a 3ª temporada de Daredevil: Born Again fica na linha do tempo do MCU';
  const kpop = 'BABYMONSTER, Kim Seon-ho e LiSA: shows e fanmeetings que chegam ao Brasil em 2027';
  assert.equal(tituloCortado(marvel), null);
  assert.equal(tituloValido('Marvel confirma onde a 3ª temporada de Daredevil', marvel), null);
  assert.equal(tituloCortado(kpop), null);
  assert.equal(tituloValido('BABYMONSTER, Kim Seon-ho e LiSA', kpop), null);
  assert.equal(tituloValido('BABYMONSTER, Kim Seon-ho e LiSA: shows no Brasil em 2027', kpop), 'BABYMONSTER, Kim Seon-ho e LiSA: shows no Brasil em 2027');
});

test('texto repetido: parágrafo que repete outro sai; paráfrase parcial segura; falso cognato "origens"', async () => {
  const { textoRepetido, semParagrafoRepetido, falsoCognato } = await import('./padrao-editorial.mjs');
  const a = '<p>A suspensão impede novos mods até a revisão. Isso reflete uma tendência maior no cenário de modding, como mostrou xQc clonando um jogo indie com IA recentemente, evidenciando riscos de IA na criação de conteúdo não autorizado.</p>';
  const b = '<p>Lançado em 2023, Brotato é um shooter arena top-down que já acumula mais de 117 mil avaliações na Steam.</p>';
  const c = '<p>O problema reflete uma tendência maior no cenário de modding, como mostrou <a href="/posts/x">xQc demonstra clonagem de jogo indie com IA</a> recentemente, evidenciando riscos de IA na criação de conteúdo não autorizado.</p>';
  assert.equal(textoRepetido(a + b + c), true);
  assert.equal(semParagrafoRepetido(a + b + c), a + b);
  assert.equal(textoRepetido(a + b), false);
  const astro = '<p>O mês de dezembro marca a chegada de Astro Bot ao Catálogo de Jogos PlayStation Plus Extra e Deluxe, disponível a partir de 23/12/2026.</p><p>A inclusão de Astro Bot no Catálogo PlayStation Plus Extra e Deluxe amplia o acesso a um título que antes exigia compra separada.</p>';
  assert.equal(textoRepetido(astro), false, 'mesmo assunto com dado novo não é repetição');
  assert.equal(falsoCognato('<p>posiciona a produção como referência dentro das origens da plataforma</p>'), true);
  assert.equal(falsoCognato('<p>A série volta às origens do personagem nos quadrinhos.</p>'), false);
  assert.ok(pendenciasEditoriais({ title: 'Brotato suspende Steam Workshop por mods de IA', source_url: 'https://x', content: (a + b + c).repeat(1) + '<p>' + 'texto '.repeat(120) + '</p>' }).includes('texto repetido'));
});

test('texto repetido: entradas vazias, frases curtas e blocos em comentário não contam', async () => {
  const { textoRepetido, semParagrafoRepetido, falsoCognato } = await import('./padrao-editorial.mjs');
  assert.equal(textoRepetido(''), false);
  assert.equal(textoRepetido(null), false);
  assert.equal(semParagrafoRepetido(undefined), '');
  assert.equal(falsoCognato(''), false);
  const curto = '<p>Estreia confirmada para janeiro no Brasil.</p><p>Estreia confirmada para janeiro no Brasil.</p>';
  assert.equal(textoRepetido(curto), false, 'menos de 6 radicais não conta');
  const longo = '<p>A desenvolvedora suspendeu temporariamente o Steam Workshop por causa de mods maliciosos criados com inteligência artificial.</p>';
  const bloco = `<!--a2ui:${longo}-->`;
  assert.equal(textoRepetido(longo + bloco), false, 'bloco em comentário fica de fora');
  assert.equal(semParagrafoRepetido(longo + '<p>Fonte original: x.</p>' + longo), longo + '<p>Fonte original: x.</p>');
});
