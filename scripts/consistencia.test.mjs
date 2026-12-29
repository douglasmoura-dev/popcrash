// Casos reais do PopCrash (auditoria de 15/12, issue #267), com trechos das matérias publicadas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, withSurface } from './a2ui.mjs';
import {
  consistencyChecks, datasVencidas, datasEntreMaterias, premiacaoVsTexto, nichoErrado, nichoSugerido,
  rankingEscopo, unidadesBlocoTexto, numerosDoTitulo, imagensSemCredito, termosRelacionados,
} from './consistencia.mjs';

// Post 167 (RDJ): "estreia prevista para maio de 2026" numa matéria de 15/12/2026.
const RDJ = {
  id: 167, niche: 'filmes', created_at: '2026-12-15T02:39:46Z',
  title: 'Robert Downey Jr. diz que viver Doutor Destino em Vingadores: Doomsday foi desorientador',
  tags: ['Robert Downey Jr.', 'Doutor Destino', 'Vingadores: Doomsday', 'MCU', 'Gwyneth Paltrow'],
  content: '<p>Robert Downey Jr. afirmou que retornar ao MCU foi desorientador.</p><p><strong>Vingadores: Doomsday</strong> tem estreia prevista para maio de 2026 e marca o início da nova fase dos Vingadores nos cinemas.</p>',
};
// Post 201: a outra matéria do portal, com a data certa (16/12/2026 no Brasil).
const DESTINO = {
  id: 201, title: 'Vingadores: Doutor Destino estreia em dezembro de 2026 no Brasil com elenco gigantesco',
  tags: ['Vingadores: Doutor Destino', 'Marvel'],
  content: '<p>Vingadores: Doutor Destino estreia nos cinemas brasileiros em 16 de dezembro de 2026.</p>',
};

test('167: data prevista que já passou bloqueia', () => {
  const r = datasVencidas(RDJ.content, RDJ.created_at);
  assert.equal(r.length, 1);
  assert.equal(r[0].level, 'bloqueia');
  assert.match(r[0].msg, /maio de 2026/);
});

test('passado ("estreou em maio") e data futura não são aviso', () => {
  assert.equal(datasVencidas('<p>O filme estreou em maio de 2026 nos cinemas.</p>', '2026-12-15').length, 0);
  assert.equal(datasVencidas('<p>O jogo chega em abril de 2027 ao PC.</p>', '2026-12-15').length, 0);
});

test('18/12 Clair Obscur: lançamento passado em outra oração da frase com "chega" não bloqueia', () => {
  const html = '<p>Lançado em abril de 2025, o jogo chega agora ao estádio com a trilha sonora ao vivo.</p>' +
    '<p>O jogo, lançado em abril de 2025, chega ao segundo show em março de 2027.</p>' +
    '<p>Clair Obscur: Expedition 33 foi lançado em abril de 2025 e chega a novos públicos com o show.</p>';
  assert.equal(datasVencidas(html, '2026-12-18').length, 0);
  // Previsão vencida de verdade continua bloqueando, mesmo com passado em outra oração.
  const r = datasVencidas('<p>Lançado em 2024, o jogo chega ao Switch 2 em abril de 2025, segundo a Nintendo.</p>', '2026-12-18');
  assert.equal(r.length, 1);
});

test('167 x 201: mesma estreia com datas diferentes entre matérias', () => {
  const r = datasEntreMaterias(RDJ, [DESTINO]);
  assert.equal(r.length, 1);
  assert.equal(r[0].outra, 201);
  assert.match(r[0].msg, /16 de dezembro de 2026/);
  // Mesma data: sem aviso.
  assert.equal(datasEntreMaterias(DESTINO, [{ ...DESTINO, id: 9 }]).length, 0);
});

test('termos para buscar matérias relacionadas incluem a franquia', () => {
  assert.ok(termosRelacionados(RDJ).includes('Vingadores'));
});

// Post 308 (GTA 6): bloco com 6 categorias (5 vitórias) e texto com "oito estatuetas".
const premiacao = {
  component: 'Premiacao', titulo: 'The Game Awards 2026', evento: 'The Game Awards 2026', destaque: 'GTA 6',
  categorias: [
    { categoria: 'Jogo do Ano', indicados: [], vencedor: 'GTA 6' },
    { categoria: 'Melhor Direção', indicados: [], vencedor: 'GTA 6' },
    { categoria: 'Melhor Narrativa', indicados: [], vencedor: 'GTA 6' },
    { categoria: 'Melhor Trilha Sonora', indicados: [], vencedor: 'GTA 6' },
    { categoria: 'Melhor Jogo de Ação e Aventura', indicados: [], vencedor: 'GTA 6' },
    { categoria: 'Melhor Direção de Arte', indicados: [], vencedor: 'The Legend of Zelda: Ocarina of Time Remake' },
  ],
};
const TEXTO_308 = '<p>GTA 6 vendeu 60 milhões de cópias.</p><p>Na quinta-feira (11), GTA 6 levou o prêmio de Jogo do Ano no The Game Awards 2026 e fechou a noite com oito estatuetas.</p>';
const post308 = (bloco) => ({ id: 308, niche: 'games', title: 'GTA 6 atinge 60 milhões de cópias', content: withSurface(TEXTO_308, buildSurface([bloco])) });

test('308: Premiacao com 5 vitórias e texto com 8 vira aviso de escopo', () => {
  const r = premiacaoVsTexto(post308(premiacao));
  assert.equal(r.length, 1);
  assert.match(r[0].msg, /5 vitória\(s\).*fala em 8/);
});

test('308: título do bloco que explica o recorte não avisa', () => {
  assert.equal(premiacaoVsTexto(post308({ ...premiacao, titulo: 'The Game Awards 2026: 5 das 8 vitórias' })).length, 0);
});

// Posts 303 e 270: games classificados em Tech & IA.
test('303/270: notícia de games em Tech & IA', () => {
  const p303 = {
    niche: 'tech_ai', title: 'Silver Palace e Commandos Origins lideram lista de lançamentos de games na semana',
    excerpt: 'Nova lista traz RPG de ação gratuito e estratégia em tempo real para PC, consoles e mobile.',
    tags: ['Silver Palace', 'Commandos: Origins'], content: '<p>Os jogos chegam ao PS5, Xbox e Steam.</p>',
  };
  const p270 = {
    niche: 'tech_ai', title: 'Epic Games libera Horn de graça no Android até 17 de dezembro',
    excerpt: 'Jogo de ação e aventura de 2012 pode ser resgatado grátis no app da Epic Games Store para celular.',
    tags: ['Epic Games', 'Epic Games Store', 'Horn'], content: '<p>O jogo de aventura fica na conta para sempre. Jogadores resgatam pela Epic Games Store.</p>',
  };
  assert.equal(nichoErrado(p303)[0]?.sugerido, 'games');
  assert.equal(nichoErrado(p270)[0]?.sugerido, 'games');
  // Tecnologia de verdade fica onde está.
  assert.equal(nichoErrado({ niche: 'tech_ai', title: 'Windows 11 recebe correção para bug no Bluetooth', content: '<p>A Microsoft lançou uma atualização do Windows para celular e app.</p>' }).length, 0);
});

test('anime fora de Animes é sugerido', () => {
  const s = nichoSugerido({ niche: 'cultura_pop', title: 'Novo anime de One Piece no Crunchyroll', content: '<p>O anime estreia em simulcast; o mangá segue.</p>' });
  assert.equal(s?.niche, 'animes');
});

test('1198/1201: o que não é anime sai de Animes', () => {
  const demolidor = {
    niche: 'animes', title: 'Marvel confirma onde a 3ª temporada de Daredevil', source_url: 'https://www.polygon.com/daredevil/',
    content: '<p>A Marvel confirmou a posição da terceira temporada de Daredevil: Born Again.</p>',
  };
  const kpop = {
    niche: 'animes', title: 'BABYMONSTER, Kim Seon-ho e LiSA', excerpt: 'Agenda de 2027 com shows e o retorno de LiSA ao Anime Friends',
    content: '<p>Fãs de k-pop e k-drama terão shows. LiSA canta no Anime Friends 2027, maior evento de anime da América Latina.</p>',
  };
  assert.deepEqual([nichoSugerido(demolidor)?.niche, nichoSugerido(demolidor)?.forte], ['filmes', true]);
  assert.deepEqual([nichoSugerido(kpop)?.niche, nichoSugerido(kpop)?.forte], ['cultura_pop', true]);
  // Já em Cultura Pop, o nome do evento não puxa de volta para Animes.
  assert.equal(nichoSugerido({ ...kpop, niche: 'cultura_pop', tags: ['Anime Friends', 'Anime Friends 2027'] }), null);
});

test('anime de verdade fica em Animes', () => {
  assert.equal(nichoSugerido({ niche: 'animes', title: 'One-Punch Man: parte 2 da 3ª temporada', content: '<p>O anime volta à Netflix.</p>', source_url: 'https://variety.com/x' }), null);
  // Fonte só de anime sem a palavra "anime"; live-action na mesma fonte vai para Filmes & Séries.
  const jbox = { niche: 'animes', title: 'Dragon Ball Super chega dublado ao Claro TV+', content: '<p>A série tem todos os episódios.</p>', source_url: 'https://www.jbox.com.br/2026/12/27/x/' };
  assert.equal(nichoSugerido(jbox), null);
  assert.equal(nichoSugerido({ niche: 'animes', title: 'Zelda: trailer do filme live-action revela elenco', source_url: 'https://animenew.com.br/x/' })?.niche, 'filmes');
});

test('ranking que promete top 10 com 11 itens bloqueia', () => {
  const itens = Array.from({ length: 11 }, (_, i) => ({ nome: `Jogo ${i}`, valor: `${100 - i} milhões` }));
  assert.equal(rankingEscopo([{ component: 'Ranking', titulo: 'Top 10 mais vendidos', itens }])[0]?.level, 'bloqueia');
  assert.equal(rankingEscopo([{ component: 'Ranking', titulo: 'Jogos mais vendidos (top 11 com GTA 6)', itens }]).length, 0);
});

test('mesmo número com moeda ou escala diferente vira aviso', () => {
  const blocks = [{ component: 'Numeros', itens: [{ valor: 'US$ 3,79 bilhões', rotulo: 'receita' }] }];
  assert.equal(unidadesBlocoTexto('<p>O jogo faturou R$ 3,79 bilhões no primeiro dia.</p>', blocks).length, 1);
  assert.equal(unidadesBlocoTexto('<p>O jogo faturou US$ 3,79 bilhões no primeiro dia.</p>', blocks).length, 0);
});

test('número do título sem apoio no texto', () => {
  assert.equal(numerosDoTitulo({ title: 'GTA 6 vende 70 milhões', content: '<p>GTA 6 vendeu 60 milhões de cópias.</p>' }).length, 1);
  assert.equal(numerosDoTitulo({ title: 'GTA 6 vende 60 milhões', content: '<p>GTA 6 vendeu 60 milhões de cópias.</p>' }).length, 0);
});

test('imagem de bloco sem crédito', () => {
  assert.equal(imagensSemCredito([{ component: 'Galeria', imagens: [{ url: 'https://x/a.jpg', alt: 'a' }] }]).length, 1);
  assert.equal(imagensSemCredito([{ component: 'Galeria', imagens: [{ url: 'https://x/a.jpg', alt: 'a', credito: 'Steam' }] }]).length, 0);
});

test('matéria consistente passa limpa', () => {
  assert.deepEqual(consistencyChecks({ ...DESTINO, niche: 'filmes', created_at: '2026-12-12' }), []);
});
