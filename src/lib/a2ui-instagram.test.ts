import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instagramIds, instagramMeta, withEmbeds } from '../../scripts/embeds.mjs';
import { buildSurface, surfaceBlocks, surfaceText } from '../../scripts/a2ui.mjs';

const EMBED = '<blockquote class="instagram-media" data-instgrm-permalink="https://www.instagram.com/p/DAbc123_xyZ/?utm_source=ig_embed"></blockquote>'
  + ' <a href="https://www.instagram.com/popcrash/">perfil</a> <a href="https:\\/\\/www.instagram.com\\/reels\\/C9zz-11AAbb\\/">reel</a>'
  + ' <a href="https://instagram.com/nasa/p/DAbc123_xyZ/">repetido</a>';
const PAGINA = '<a class="Username"><span class="UsernameText">capcom_br</span></a><div class="Caption"><a class="CaptionUsername" href="x">capcom_br</a><br /><br />Resident Evil &amp; amigos chegam em 2027! &#x1F9DF;<div class="CaptionComments"></div></div>';

test('Instagram: só posts (p, reel, tv), sem perfil e sem repetir', () => {
  assert.deepEqual(instagramIds(EMBED), [{ tipo: 'p', id: 'DAbc123_xyZ' }, { tipo: 'reel', id: 'C9zz-11AAbb' }]);
  assert.deepEqual(instagramIds('<a href="https://www.instagram.com/popcrash/">siga</a>'), []);
});

test('Instagram: autor e legenda da página de embed; post quebrado = null', () => {
  assert.deepEqual(instagramMeta(PAGINA), { autor: 'capcom_br', legenda: 'Resident Evil & amigos chegam em 2027! 🧟' });
  assert.equal(instagramMeta('<div class="EmbedIsBroken"></div>'), null);
  assert.deepEqual(instagramMeta('<html></html>'), {});
});

test('Instagram: bloco do código, fora da conta de blocos, depois do parágrafo que fala do post', async () => {
  const urls: string[] = [];
  const fetchFn = async (u: string) => {
    urls.push(u);
    if (u.includes('C9zz-11AAbb')) return { ok: false, status: 404, text: async () => '' } as Response;
    return { ok: true, status: 200, text: async () => PAGINA } as Response;
  };
  const base = buildSurface([{ component: 'Destaques', itens: ['Um ponto', 'Outro ponto'] }])!;
  const content = '<p>A Capcom anunciou o jogo.</p><p>A empresa publicou nas redes sociais um teaser.</p>';
  const s = await withEmbeds(base, EMBED, fetchFn as typeof fetch, content);
  const ig = surfaceBlocks(s).filter((b: any) => b.component === 'Instagram');
  assert.equal(ig.length, 1, 'reel removido (404) não entra');
  assert.equal(ig[0].autor, 'capcom_br');
  assert.equal(ig[0].apos, 2);
  assert.ok(urls.every((u) => u.startsWith('https://www.instagram.com/')));
  assert.ok(!surfaceText(s).includes('amigos'), 'legenda do autor do post não entra no anti-cópia');
  // Sem rede: entra só com o link.
  const semRede = await withEmbeds(null, EMBED, (async () => { throw new Error('rede'); }) as unknown as typeof fetch);
  assert.deepEqual(surfaceBlocks(semRede).map((b: any) => [b.component, b.midia, b.autor]), [['Instagram', 'DAbc123_xyZ', undefined], ['Instagram', 'C9zz-11AAbb', undefined]]);
  // No máximo 2 posts por matéria.
  const tres = ['DAbc123_xyZ', 'DAbc123_xy2', 'DAbc123_xy3'].map((midia) => ({ component: 'Instagram', provedor: 'instagram', tipo: 'p', midia }));
  assert.equal(surfaceBlocks(buildSurface(tres)).length, 2);
});

test('Instagram: validação do bloco (id, tipo, autor)', () => {
  assert.equal(buildSurface([{ component: 'Instagram', provedor: 'instagram', tipo: 'story', midia: 'DAbc123_xyZ' }]), null);
  assert.equal(buildSurface([{ component: 'Instagram', provedor: 'instagram', tipo: 'p', midia: 'a/b' }]), null);
  const [b] = surfaceBlocks(buildSurface([{ component: 'Instagram', provedor: 'instagram', tipo: 'p', midia: 'DAbc123_xyZ', autor: '<script>' }]));
  assert.equal(b.autor, undefined);
});
