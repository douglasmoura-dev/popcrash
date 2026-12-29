import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aindaVale, buildHub, quandoDe, type HubPost } from './category-hub.ts';

const NOW = new Date('2026-12-15T04:00:00Z');
// Matérias reais publicadas no PopCrash (14/12/2026), blocos decodificados da superfície gravada.
const REAIS: (HubPost & { niche: string })[] = JSON.parse(readFileSync(new URL('../../scripts/evals/hub-real.json', import.meta.url), 'utf8'));
const doNicho = (n: string) => REAIS.filter((p) => p.niche === n);
const post = (id: number, blocks: Record<string, unknown>[]): HubPost => ({ id, title: `Matéria ${id}`, slug: `materia-${id}`, created_at: '2026-12-14T00:00:00Z', blocks });

test('quandoDe: dia completo, mês/ano e iso; ano sozinho ou dia sem ano não entram', () => {
  assert.equal(quandoDe('21 de fevereiro de 2027'), '2027-02-21');
  assert.equal(quandoDe('abril de 2027'), '2027-04');
  assert.equal(quandoDe('Em março de 2027'), '2027-03');
  assert.equal(quandoDe('qualquer', '2027-01-02'), '2027-01-02');
  assert.equal(quandoDe('1970'), null);
  assert.equal(quandoDe('19 de novembro'), null);
  assert.equal(quandoDe('primeiro trimestre de 2027'), null);
});

test('aindaVale: compara no fuso de Brasília; mês corrente ainda vale', () => {
  // 04h UTC = 01h de 15/12 em Brasília: hoje ainda vale, ontem não.
  assert.equal(aindaVale('2026-12-15', NOW), true);
  assert.equal(aindaVale('2026-12-14', NOW), false);
  assert.equal(aindaVale('2026-12-15', new Date('2026-12-15T02:00:00Z')), true);
  assert.equal(aindaVale('2026-12', NOW), true);
  assert.equal(aindaVale('2026-11', NOW), false);
});

test('Animes (real): temporadas e estreia de abril de 2027, sem duplicar o marco da cronologia', () => {
  const mods = buildHub('animes', doNicho('animes'), NOW);
  const ids = mods.map((m) => m.id);
  // Free Fire só estreia em abril: ainda não há onde assistir, então o módulo não aparece.
  assert.deepEqual(ids, ['temporadas', 'estreias']);
  // Depois da estreia, o mesmo dado real volta a mostrar onde assistir.
  const depois = buildHub('animes', doNicho('animes'), new Date('2027-05-10T12:00:00Z'));
  assert.deepEqual(depois.find((m) => m.id === 'streaming')!.itens!.map((i) => [i.titulo, i.detalhe]), [['Free Fire: Daybreak', 'YouTube']]);
  const estreias = mods.find((m) => m.id === 'estreias')!.itens!;
  assert.equal(estreias.length, 1);
  assert.equal(estreias[0].titulo, 'Free Fire: Daybreak');
  assert.equal(estreias[0].data, 'abril de 2027');
  assert.equal(estreias[0].fonte.slug, 'free-fire-daybreak-estreia-gratis-no-youtube-em-abril-de-2027');
});

test('Filmes (real): estreia futura da cronologia/ficha e Numeros renderizados da matéria', () => {
  const mods = buildHub('filmes', doNicho('filmes'), NOW);
  const estreias = mods.find((m) => m.id === 'estreias')!.itens!;
  assert.equal(estreias[0].titulo, 'O Cavaleiro dos Sete Reinos');
  assert.equal(estreias[0].quando, '2027-02-21');
  // Sem número de bilheteria nas matérias: o módulo não aparece (nada de componente vazio).
  assert.ok(!mods.some((m) => m.id === 'bilheteria'));
  assert.ok(mods.find((m) => m.id === 'numeros')!.blocos!.every((b) => b.b.component === 'Numeros'));
});

test('Games (real): ranking com números da fonte; GTA 6 "19 de novembro" (sem ano) não vira lançamento', () => {
  const mods = buildHub('games', doNicho('games'), NOW);
  assert.ok(!mods.some((m) => m.id === 'lancamentos'));
  const rank = mods.find((m) => m.id === 'rankings')!.blocos!;
  assert.equal(rank[0].b.component, 'Ranking');
  assert.match(rank[0].fonte.slug, /^gta-6/);
});

test('Tech (real): comparador lado a lado e números; Cultura Pop (real): artista da ficha', () => {
  assert.deepEqual(buildHub('tech_ai', doNicho('tech_ai'), NOW).map((m) => m.id), ['comparadores', 'numeros']);
  const art = buildHub('cultura_pop', doNicho('cultura_pop'), NOW).find((m) => m.id === 'artistas')!.itens!;
  assert.deepEqual(art.map((i) => i.titulo), ['Doechii']);
});

test('Games: requisitos (nível recomendado), preços, notas e lançamento datado; data passada fica fora', () => {
  const mods = buildHub('games', [
    post(1, [
      { component: 'FichaJogo', nome: 'Jogo X', lancamento: '10 de março de 2027', plataformas: ['PS5', 'PC'] },
      { component: 'Requisitos', jogo: 'Jogo X', niveis: [{ nome: 'Mínimo', gpu: 'GTX 1060' }, { nome: 'Recomendado', gpu: 'RTX 3070', ram: '16 GB' }] },
    ]),
    post(2, [
      { component: 'FichaJogo', nome: 'Jogo Velho', lancamento: '1 de janeiro de 2026' },
      { component: 'Precos', itens: [{ rotulo: 'Edição padrão', valor: 'R$ 349,90' }] },
      { component: 'Notas', itens: [{ veiculo: 'Metacritic', nota: '92' }] },
    ]),
  ], NOW);
  const by = Object.fromEntries(mods.map((m) => [m.id, m]));
  assert.deepEqual(by.lancamentos.itens!.map((i) => i.titulo), ['Jogo X']);
  assert.equal(by.requisitos.itens![0].detalhe, 'Recomendado: RTX 3070 · 16 GB de RAM');
  assert.equal(by.precos.itens![0].detalhe, 'R$ 349,90');
  assert.equal(by.notas.itens![0].detalhe, 'Metacritic 92');
  assert.ok(!by.rankings && !by.numeros);
});

test('Animes: episódios futuros com serviço; Filmes: bilheteria só com bloco que fala de arrecadação', () => {
  const an = buildHub('animes', [post(1, [{ component: 'Episodios', serie: 'Anime Y', onde: [{ servico: 'Crunchyroll' }], itens: [
    { numero: 1, titulo: 'Começo', data: '5 de dezembro de 2026' },
    { numero: 2, titulo: 'Volta', data: '9 de janeiro de 2027' },
  ] }])], NOW);
  const ep = an.find((m) => m.id === 'episodios')!.itens!;
  assert.deepEqual(ep.map((i) => i.titulo), ['Anime Y, episódio 2']);
  assert.equal(ep[0].detalhe, 'Volta · Crunchyroll');

  const fi = buildHub('filmes', [
    post(1, [{ component: 'Barras', titulo: 'Bilheteria no fim de semana', unidade: 'US$ mi', itens: [{ rotulo: 'A', valor: 50 }, { rotulo: 'B', valor: 30 }] }]),
    post(2, [{ component: 'Barras', titulo: 'Duração dos filmes', itens: [{ rotulo: 'A', valor: 120 }, { rotulo: 'B', valor: 90 }] }]),
  ], NOW);
  const bil = fi.find((m) => m.id === 'bilheteria')!.blocos!;
  assert.equal(bil.length, 1);
  assert.equal(bil[0].fonte.slug, 'materia-1');
});

test('Sem blocos ou nicho desconhecido: nenhum módulo; limite de 6 itens por módulo', () => {
  assert.deepEqual(buildHub('games', [post(1, [])], NOW), []);
  assert.deepEqual(buildHub('outro', REAIS, NOW), []);
  const muitos = Array.from({ length: 9 }, (_, i) => post(i + 1, [{ component: 'FichaJogo', nome: `Jogo ${i}`, lancamento: `${i + 1} de março de 2027` }]));
  assert.equal(buildHub('games', muitos, NOW).find((m) => m.id === 'lancamentos')!.itens!.length, 6);
});

// Painel de 29/12/2026 (print do Douglas): canal japonês, cinema do Japão, obra repetida e frase no lugar do nome.
test('Onde assistir e Temporadas: só o que dá para ver no Brasil, sem obra repetida nem inédita', () => {
  const ficha = (nome: string, extra: Record<string, unknown>) => ({ component: 'FichaTitulo', nome, tipo: 'anime', ...extra });
  const mods = buildHub('animes', [
    post(1, [ficha('Isshiki-san', { plataformas: ['AT-X'] })]),
    post(2, [{ component: 'OndeAssistir', obra: 'Medalist', itens: [{ servico: 'cinemas japoneses' }] }]),
    post(3, [{ component: 'OndeAssistir', obra: 'Window Between Us', itens: [{ servico: 'Crunchyroll' }] }]),
    post(4, [ficha('Pokémon Horizontes', { plataformas: ['TV Tokyo', 'Netflix'] })]),
    post(5, [ficha('Mado (Window Between Us)', { estreia: '2027', plataformas: ['Crunchyroll'] })]),
    post(6, [ficha('Diários de uma Apotecária', { temporadas: '3', plataformas: ['Crunchyroll'] })]),
    post(7, [{ component: 'OndeAssistir', obra: 'Anime Z', itens: [{ servico: 'Netflix', regiao: 'Japão' }, { servico: 'Prime Video', regiao: 'Brasil' }] }]),
    { ...post(8, [ficha('Healing Magic', { estreia: 'Julho de 2027', plataformas: ['Crunchyroll'] })]), title: 'Healing Magic: 2ª temporada em julho' },
  ], NOW);
  const de = (id: string) => mods.find((m) => m.id === id)!.itens!.map((i) => [i.titulo, i.detalhe]);
  assert.deepEqual(de('streaming'), [
    ['Pokémon Horizontes', 'Netflix'], ['Diários de uma Apotecária', 'Crunchyroll'], ['Anime Z', 'Prime Video'], ['Healing Magic', 'Crunchyroll'],
  ]);
  assert.ok(!JSON.stringify(mods).match(/AT-X|TV Tokyo|japoneses/));
});

test('Mesma obra com e sem o outro nome entre parênteses aparece uma vez; qualificador não junta obras diferentes', () => {
  const f = (nome: string) => ({ component: 'FichaTitulo', nome, tipo: 'anime', temporadas: '1' });
  const t = buildHub('animes', [post(1, [f('Window Between Us')]), post(2, [f('Mado (Window Between Us)')]), post(3, [f('Anime A (2ª temporada)')]), post(4, [f('Anime B (2ª temporada)')])], NOW);
  assert.deepEqual(t.find((m) => m.id === 'temporadas')!.itens!.map((i) => i.titulo), ['Window Between Us', 'Anime A (2ª temporada)', 'Anime B (2ª temporada)']);
});

test('Próximas estreias: nome da obra no título; anúncio e data adiada da cronologia ficam fora', () => {
  const mods = buildHub('animes', [post(1, [
    { component: 'FichaTitulo', nome: 'Madoka Magica: Walpurgisnacht Rising', tipo: 'filme' },
    { component: 'Cronologia', eventos: [
      { data: 'Dezembro de 2026', texto: 'Sato Company confirma oficialmente na CCXP 2026' },
      { data: '14 de janeiro de 2027', texto: 'Data original prevista para o Brasil (adiada)' },
      { data: '18 de fevereiro de 2027', texto: 'Nova data confirmada para estreia nos cinemas brasileiros' },
      { data: '2 de janeiro de 2027', texto: 'Trilogia de filmes anteriores chega dublada à Netflix' },
    ] },
  ])], NOW);
  assert.deepEqual(mods.find((m) => m.id === 'estreias')!.itens!.map((i) => [i.titulo, i.data, i.detalhe]), [
    ['Madoka Magica: Walpurgisnacht Rising', '2 de janeiro de 2027', 'Trilogia de filmes anteriores chega dublada à Netflix'],
    ['Madoka Magica: Walpurgisnacht Rising', '18 de fevereiro de 2027', 'Nova data confirmada para estreia nos cinemas brasileiros'],
  ]);
});
