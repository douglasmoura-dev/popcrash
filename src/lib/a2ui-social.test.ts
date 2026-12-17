import { test } from 'node:test';
import assert from 'node:assert/strict';
import { socialIds, socialBlocos, socialEmbedUrl, socialLink } from '../../scripts/social.mjs';
import { withEmbeds } from '../../scripts/embeds.mjs';
import { buildSurface, surfaceBlocks } from '../../scripts/a2ui.mjs';

const HTML = `<blockquote class="twitter-tweet"><p>Vem aí</p><a href="https://twitter.com/CapcomUSA_/status/1869000000000000001?ref_src=twsrc">Dec 17</a></blockquote>
<a href="https://x.com/CapcomUSA_">perfil</a> <a href="https:\\/\\/x.com\\/i\\/status\\/1869000000000000001">repetido</a>
<a href="https://bsky.app/profile/polygon.com/post/3lbcdefghijk2">bsky</a>
<a href="https://www.tiktok.com/@playstation/video/7449000000000000000">tt</a>
<a href="https://www.reddit.com/r/Games/comments/1hg2abc/titulo/">reddit</a>
<a href="https://www.threads.net/@nintendo/post/DDabc12XyZ">threads</a>`;

test('socialIds: posts (não perfis) de cada rede, sem repetir, na ordem', () => {
  assert.deepEqual(socialIds(HTML).map((p) => `${p.provedor}:${p.id}`), [
    'x:1869000000000000001', 'bluesky:polygon.com/3lbcdefghijk2', 'tiktok:7449000000000000000', 'reddit:Games/1hg2abc', 'threads:nintendo/DDabc12XyZ',
  ]);
});

const DID = 'did:plc:abcdefghijklmnopqrstuvwx';
const provedor = async (url: string) => {
  const u = decodeURIComponent(url);
  const json = (o: object) => ({ ok: true, json: async () => o, text: async () => '' });
  if (u.includes('publish.twitter.com')) return json({ author_name: 'Capcom USA', author_url: 'https://twitter.com/CapcomUSA_', html: '<blockquote><p lang="en">Resident Evil &amp; mais <a href="x">pic</a></p></blockquote>' });
  if (u.includes('embed.bsky.app')) return json({ author_name: 'Polygon', html: `<blockquote data-bluesky-uri="at://${DID}/app.bsky.feed.post/3lbcdefghijk2"><p>Oi</p></blockquote>` });
  if (u.includes('tiktok.com/oembed')) return { ok: false, json: async () => ({}) };
  return { ok: false };
};

test('socialBlocos: só entra post confirmado pelo provedor, até 3', async () => {
  const blocos = await socialBlocos(HTML, [], provedor as any);
  assert.deepEqual(blocos.map((b: any) => `${b.provedor}:${b.midia}`), ['x:1869000000000000001', `bluesky:${DID}/3lbcdefghijk2`]);
  assert.equal(blocos[0].autor, 'CapcomUSA_');
  assert.equal(blocos[0].texto, 'Resident Evil & mais pic');
});

test('withEmbeds: Social fora da conta de blocos, validado e com embed oficial', async () => {
  const base = buildSurface([{ component: 'Destaques', itens: ['a', 'b'] }]);
  const s = await withEmbeds(base, HTML, provedor as any, '<p>A Capcom postou no X.</p>');
  const sociais = surfaceBlocks(s).filter((b: any) => b.component === 'Social');
  assert.equal(sociais.length, 2);
  assert.equal(socialEmbedUrl('x', sociais[0].midia), 'https://platform.twitter.com/embed/Tweet.html?id=1869000000000000001&dnt=true&theme=dark');
  assert.equal(socialLink('x', sociais[0].midia, sociais[0].autor), 'https://x.com/CapcomUSA_/status/1869000000000000001');
  assert.equal(socialEmbedUrl('bluesky', sociais[1].midia), `https://embed.bsky.app/embed/${DID}/app.bsky.feed.post/3lbcdefghijk2`);
});

test('Social: validação do bloco gravado', () => {
  assert.equal(buildSurface([{ component: 'Social', provedor: 'x', midia: '../evil' }]), null);
  assert.equal(buildSurface([{ component: 'Social', provedor: 'myspace', midia: '123456' }]), null);
  assert.equal(socialEmbedUrl('reddit', 'Games/1hg2abc/../x'), '');
  const [b] = surfaceBlocks(buildSurface([{ component: 'Social', provedor: 'reddit', midia: 'Games/1hg2abc', autor: '<script>' }]));
  assert.equal(b.autor, undefined);
});
