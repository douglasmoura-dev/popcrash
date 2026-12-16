import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, withSurface } from '../../scripts/a2ui.mjs';
import { withCastPhotos } from '../../scripts/cast-photos.mjs';
import { montarEntidade, entidadeLd, mesmaObra, nomeCanonico, type PostEntidade } from './entidade.ts';

const fonte = 'Grand Theft Auto VI, da Rockstar Games, ação e aventura para PS5 e Xbox Series, chega em 2026. ' +
  'Metacritic deu 98. O jogo vendeu 60 milhões de cópias. Lucia e Jason são os protagonistas. Trailer oficial.';
const post = (id: number, title: string, tags: string[], blocos: Record<string, unknown>[], extra: Partial<PostEntidade> = {}): PostEntidade => ({
  id, title, slug: `post-${id}`, created_at: `2026-12-${String(10 + id).padStart(2, '0')}T12:00:00Z`, tags,
  cover_url: `https://img.popcrash.com.br/${id}.jpg`, cover_credit: `Crédito ${id}`, cover_license: 'CC BY',
  content: withSurface(`<p>${fonte}</p>`, buildSurface(blocos, fonte)), ...extra,
});
const ficha = { component: 'FichaJogo', nome: 'Grand Theft Auto VI', desenvolvedora: 'Rockstar Games', genero: 'Ação e aventura', plataformas: ['PS5', 'Xbox Series'], lancamento: '2026' };

test('jogo: ficha, números, trailer e personagens só das matérias sobre ele', () => {
  const posts = [
    post(3, 'Outro jogo cita GTA', ['Outro Jogo', 'Grand Theft Auto VI'], [
      { component: 'Notas', itens: [{ veiculo: 'Metacritic', nota: '50' }] },
    ]),
    post(2, 'GTA VI ganha trailer', ['Grand Theft Auto VI'], [
      ficha,
      { component: 'Trailer', videoId: 'AAAAAAAAAAA', titulo: 'Grand Theft Auto VI Trailer 2' },
      { component: 'Notas', itens: [{ veiculo: 'Metacritic', nota: '98' }] },
      { component: 'Numeros', itens: [{ valor: '60 milhões', rotulo: 'cópias vendidas' }, { valor: '98', rotulo: 'nota no Metacritic' }] },
      { component: 'Personagens', itens: [{ nome: 'Lucia', descricao: 'protagonista' }, { nome: 'Jason', descricao: 'parceiro de Lucia' }] },
    ]),
  ];
  const e = montarEntidade('Grand Theft Auto VI', 'grand-theft-auto-vi', posts);
  assert.equal(e.tipo, 'jogo');
  assert.deepEqual(e.linha, ['Rockstar Games', 'Ação e aventura']);
  // A nota 50 é de outra matéria (sobre outro jogo) e não entra.
  assert.deepEqual(e.notas.map((n) => [n.nota, n.post]), [['98', 'post-2']]);
  assert.equal(e.desempenho[0]?.post, 'post-2');
  assert.equal(e.fichaPost, 'post-2');
  assert.deepEqual(e.numeros.map((n) => n.rotulo), ['Metacritic', 'cópias vendidas', 'Lançamento']);
  assert.deepEqual(e.numeros.map((n) => n.valor), ['98', '60 milhões', '2026']);
  assert.equal(e.trailers[0]?.videoId, 'AAAAAAAAAAA');
  assert.deepEqual(e.personagens.map((p) => p.nome), ['Lucia', 'Jason']);
  assert.equal(e.capa?.credito, 'Crédito 2');
  assert.equal(e.historico.length, 2);
  const ld = entidadeLd(e, 'https://x/tema/gta', (u) => u);
  assert.equal(ld['@type'], 'VideoGame');
  assert.deepEqual(ld.gamePlatform, ['PS5', 'Xbox Series']);
});

test('empresa: aparece como desenvolvedora na ficha de um jogo', () => {
  const posts = [post(2, 'GTA VI', ['Grand Theft Auto VI', 'Rockstar Games'], [ficha])];
  const e = montarEntidade('Rockstar Games', 'rockstar-games', posts);
  assert.equal(e.tipo, 'empresa');
  assert.deepEqual(e.obras.map((o) => [o.nome, o.papel]), [['Grand Theft Auto VI', 'Desenvolvimento']]);
  assert.equal(e.notas.length, 0);
  assert.deepEqual(e.ficha, []);
  assert.deepEqual(e.linha, ['Empresa']);
});

test('tema sem ficha nem papel: só notícias, sem dado inventado', () => {
  const posts = [post(1, 'Nota qualquer', ['Indústria'], [])];
  const e = montarEntidade('Indústria', 'industria', posts);
  assert.equal(e.tipo, 'tema');
  assert.deepEqual(e.ficha, []);
  assert.deepEqual(e.numeros, [{ valor: '1', rotulo: 'Matéria' }]);
});

test('identidade: sigla e número romano são a mesma obra; número diferente não', () => {
  assert.ok(mesmaObra('GTA 6', 'Grand Theft Auto VI'));
  assert.ok(mesmaObra('GTA VI', 'Grand Theft Auto 6'));
  assert.ok(!mesmaObra('GTA 5', 'Grand Theft Auto VI'));
  assert.ok(!mesmaObra('Lucia', 'Grand Theft Auto VI'));
});

test('nomeCanonico: página da sigla aponta para a do nome da ficha, só se a matéria tiver as duas tags', () => {
  const p = post(2, 'GTA 6', ['GTA 6', 'Grand Theft Auto VI'], [ficha]);
  assert.equal(nomeCanonico('GTA 6', [p]), 'Grand Theft Auto VI');
  assert.equal(nomeCanonico('GTA 6', [post(2, 'GTA 6', ['GTA 6'], [ficha])]), null);
  assert.equal(nomeCanonico('Grand Theft Auto VI', [p]), null);
});

test('franquia: fichas de 2+ obras com o nome da tag no começo', () => {
  const f = (nome: string) => ({ ...ficha, nome });
  const fonteRe = 'Grand Theft Auto VI e Grand Theft Auto V, da Rockstar Games, ação e aventura para PS5 e Xbox Series, chega em 2026.';
  const mk = (id: number, nome: string) => ({ ...post(id, nome, ['Grand Theft Auto'], []), content: withSurface(`<p>${fonteRe}</p>`, buildSurface([f(nome)], fonteRe)) });
  const e = montarEntidade('Grand Theft Auto', 'grand-theft-auto', [mk(1, 'Grand Theft Auto VI'), mk(2, 'Grand Theft Auto V')]);
  assert.equal(e.tipo, 'franquia');
  assert.deepEqual(e.obras.map((o) => o.nome), ['Grand Theft Auto VI', 'Grand Theft Auto V']);
});

test('filme e pessoa: FichaTitulo define o tipo; quem dirige vira pessoa com a obra', () => {
  const fonteF = 'Duna Parte Três, filme dirigido por Denis Villeneuve, ficção científica, estreia em 2026 nos cinemas.';
  const fichaF = { component: 'FichaTitulo', nome: 'Duna Parte Três', tipo: 'filme', direcao: 'Denis Villeneuve', genero: 'ficção científica', estreia: '2026' };
  const p = { ...post(1, 'Duna', ['Duna Parte Três', 'Denis Villeneuve'], []), content: withSurface(`<p>${fonteF}</p>`, buildSurface([fichaF], fonteF)) };
  const filme = montarEntidade('Duna Parte Três', 'duna-parte-tres', [p]);
  assert.equal(filme.tipo, 'filme');
  assert.equal(entidadeLd(filme, 'u', (u) => u)['@type'], 'Movie');
  const pessoa = montarEntidade('Denis Villeneuve', 'denis-villeneuve', [p]);
  assert.equal(pessoa.tipo, 'pessoa');
  assert.deepEqual(pessoa.obras.map((o) => [o.nome, o.papel]), [['Duna Parte Três', 'Direção']]);
});

test('capa do topo: pessoa usa a própria foto do elenco; matéria que só cita não empresta capa', async () => {
  const src = 'The Witcher 4, da CD Projekt Red, traz Lady Gaga como Aurelia e Matthew Lewis como Kaspar.';
  const fichaW = { component: 'FichaJogo', nome: 'The Witcher 4', desenvolvedora: 'CD Projekt Red' };
  const elenco = { component: 'Elenco', pessoas: [{ nome: 'Lady Gaga', papel: 'Aurelia' }, { nome: 'Matthew Lewis', papel: 'Kaspar' }] };
  const base = buildSurface([fichaW, elenco], src);
  const semWiki = { wd: async () => ({ search: [] }), cm: async () => ({}) };
  const tmdb = async (q: string) => ({ results: q === 'Lady Gaga' ? [{ id: 237405, name: 'Lady Gaga', profile_path: '/gaga.jpg' }] : [] });
  const p = (surface: unknown) => post(1, 'The Witcher 4 revela Lady Gaga', ['The Witcher 4', 'Lady Gaga'], [], { content: withSurface(`<p>${src}</p>`, surface) });
  const semFoto = montarEntidade('Lady Gaga', 'lady-gaga', [p(base)]);
  assert.equal(semFoto.tipo, 'pessoa');
  assert.equal(semFoto.capa, null);
  const comFoto = montarEntidade('Lady Gaga', 'lady-gaga', [p(await withCastPhotos(base, tmdb, semWiki))]);
  assert.equal(comFoto.capa?.url, 'https://image.tmdb.org/t/p/h632/gaga.jpg');
  assert.equal(comFoto.capa?.credito, 'TMDB');
  assert.equal(comFoto.capa?.retrato, true);
  // Tema citado de passagem: sem capa emprestada.
  assert.equal(montarEntidade('Netflix', 'netflix', [post(4, 'Série nova', ['Outra Série', 'Netflix'], [])]).capa, null);
});
