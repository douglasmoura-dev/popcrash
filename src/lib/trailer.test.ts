import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isTrailerNews, titleSubject, pickTrailer, findTrailer, addTrailer, hasTrailer, surfaceWithTrailer, matchesSubject, dropWrongTrailer } from '../../scripts/trailer.mjs';
import { buildSurface, splitContent, withSurface } from '../../scripts/a2ui.mjs';

const oembed = (titles: Record<string, string>) => async (url: string) => {
  const id = decodeURIComponent(url).match(/v=([\w-]{11})/)![1];
  return titles[id] ? { ok: true, json: async () => ({ title: titles[id] }) } : { ok: false, json: async () => ({}) };
};

test('detecta notícia de trailer/teaser', () => {
  assert.ok(isTrailerNews('Artificial ganha novo trailer com Andrew Garfield'));
  assert.ok(isTrailerNews('Teaser de The Batman 2'));
  assert.ok(!isTrailerNews('Bilheteria do fim de semana'));
});

test('pickTrailer só aceita vídeo cujo título no YouTube é trailer', async () => {
  const fetchFn = oembed({ aaaaaaaaaaa: 'Podcast do site', bbbbbbbbbbb: 'ARTIFICIAL | Official Trailer' }) as any;
  assert.deepEqual(await pickTrailer(['ccccccccccc', 'aaaaaaaaaaa', 'bbbbbbbbbbb'], ['Artificial'], fetchFn), { videoId: 'bbbbbbbbbbb', titulo: 'ARTIFICIAL | Official Trailer' });
  assert.equal(await pickTrailer(['aaaaaaaaaaa'], ['Artificial'], fetchFn), null);
});

test('pickTrailer recusa trailer de outro assunto (GTA 6 x Witcher 4)', async () => {
  const fetchFn = oembed({ wwwwwwwwwww: 'The Witcher 4 — World on the Brink | The Game Awards 2026 Cinematic Trailer', ggggggggggg: 'Grand Theft Auto VI Trailer 3' }) as any;
  assert.equal(await pickTrailer(['wwwwwwwwwww'], ['Grand Theft Auto VI', 'GTA 6 vence Jogo do Ano no The Game Awards 2026'], fetchFn), null);
  assert.equal((await pickTrailer(['wwwwwwwwwww', 'ggggggggggg'], ['Grand Theft Auto 6'], fetchFn))?.videoId, 'ggggggggggg');
});

test('matchesSubject compara sem acento e com romanos', () => {
  assert.ok(matchesSubject('Pokémon Legends Z-A Trailer', ['Pokemon Legends Z-A']));
  assert.ok(matchesSubject('GTA VI Trailer', ['GTA 6']));
  assert.ok(matchesSubject('GTA 6 Trailer 3', ['Grand Theft Auto VI']));
  assert.ok(matchesSubject('COD Black Ops 7 Reveal Trailer', ['Call of Duty: Black Ops 7']));
  assert.ok(!matchesSubject('The Witcher 4 Trailer', ['Grand Theft Auto VI', 'GTA 6 vence Jogo do Ano']));
  assert.ok(!matchesSubject('The Witcher 4 Trailer', ['GTA 6']));
  assert.ok(!matchesSubject('Qualquer Trailer', [null, '']));
});

test('addTrailer põe o trailer no topo, mantém os blocos e não duplica', () => {
  const video = { videoId: 'bbbbbbbbbbb', titulo: 'Trailer' };
  const base = withSurface('<p>x</p>', buildSurface([{ component: 'Destaques', itens: ['a', 'b'] }]));
  const out = addTrailer(base, video)!;
  assert.deepEqual(splitContent(out).blocks.map((b: any) => b.component), ['Trailer', 'Destaques']);
  assert.equal(splitContent(out).html, '<p>x</p>');
  assert.ok(hasTrailer(out));
  assert.equal(addTrailer(out, video), null);
  assert.ok(hasTrailer(addTrailer('<p>sem blocos</p>', video)!));
});

test('surfaceWithTrailer sem vídeo devolve a mesma superfície', () => {
  assert.equal(surfaceWithTrailer(null, null), null);
  assert.ok(surfaceWithTrailer(null, { videoId: 'bbbbbbbbbbb', titulo: 'T' }));
});

test('dropWrongTrailer tira trailer de outro assunto e mantém os outros blocos', () => {
  const base = withSurface('<p>x</p>', buildSurface([{ component: 'Destaques', itens: ['a', 'b'] }]));
  const wrong = addTrailer(base, { videoId: 'wwwwwwwwwww', titulo: 'The Witcher 4 Cinematic Trailer' })!;
  const fixed = dropWrongTrailer(wrong, ['Grand Theft Auto VI'])!;
  assert.deepEqual(splitContent(fixed).blocks.map((b: any) => b.component), ['Destaques']);
  assert.equal(dropWrongTrailer(wrong, ['The Witcher 4']), null);
});

test('aceita "Sneak Peek" como teaser e busca no YouTube só vídeo oficial', async () => {
  const titles: Record<string, string> = {
    qwdMjc7qKwA: 'Fallout Season Three - Sneak Peek | Prime Video',
    fanfanfanfa: 'Como Treinar o Seu Dragão 2 trailer (fan made)',
    oficialofic: 'Como Treinar o Seu Dragão 2 | Trailer Oficial Dublado',
  };
  const fetchFn = (async (url: string) => {
    if (url.includes('/results?')) return { ok: true, text: async () => '"videoId":"fanfanfanfa" "videoId":"oficialofic"' };
    return oembed(titles)(url);
  }) as any;
  assert.equal((await findTrailer(['qwdMjc7qKwA'], ['Fallout'], fetchFn))?.videoId, 'qwdMjc7qKwA');
  assert.equal((await findTrailer([], ['Como Treinar o Seu Dragão 2'], fetchFn))?.videoId, 'oficialofic');
  assert.equal(await findTrailer([], [null], fetchFn), null);
});

test('titleSubject corta no verbo da manchete', () => {
  assert.equal(titleSubject('Until Dawn 2 ganha trailer e data de lançamento no PS5'), 'Until Dawn 2');
  assert.equal(titleSubject('Fallout: 3ª temporada ganha teaser'), 'Fallout');
  assert.equal(titleSubject('Artificial'), 'Artificial');
});

test('busca aceita canal oficial sem "official" no título e recusa canal de fã', async () => {
  const videos: Record<string, [string, string]> = {
    fanchannel1: ['Until Dawn 2 - Announce Trailer', 'Gamer Fan BR'],
    psoficial01: ['Until Dawn 2 - Announce Trailer | PS5 Games', 'PlayStation'],
  };
  const fetchFn = async (url: string) => {
    if (url.includes('/results?')) return { ok: true, text: async () => '"videoId":"fanchannel1" "videoId":"psoficial01"' };
    const id = decodeURIComponent(url).match(/v=([\w-]{11})/)![1];
    return { ok: true, json: async () => ({ title: videos[id][0], author_name: videos[id][1] }) };
  };
  const v = await findTrailer([], [null, titleSubject('Until Dawn 2 ganha trailer e data de lançamento no PS5')], fetchFn as any);
  assert.equal(v?.videoId, 'psoficial01');
});
