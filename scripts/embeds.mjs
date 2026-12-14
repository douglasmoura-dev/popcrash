// #202 Áudio e 3D citados na fonte (Free First: decidido na geração, nunca por visita). Só provedores com player
// oficial embutível: Spotify (episódio, faixa, programa, álbum, playlist) e Sketchfab (modelo). O link tem que estar no
// HTML da notícia original; título, autor e capa vêm do oEmbed oficial do provedor. A IA nunca escolhe mídia.
import { buildSurface, surfaceBlocks } from './a2ui.mjs';

export function embedIds(html = '') {
  const t = String(html).replace(/\\\//g, '/');
  const spotify = [...t.matchAll(/open\.spotify\.com\/(?:embed\/)?(episode|track|show|album|playlist)\/([A-Za-z0-9]{22})/g)].map((m) => ({ tipo: m[1], id: m[2] }));
  const sketchfab = [...t.matchAll(/sketchfab\.com\/(?:models\/|3d-models\/[a-z0-9-]*-)([0-9a-f]{32})/g)].map((m) => m[1]);
  const uniq = (a, k) => a.filter((x, i) => a.findIndex((y) => k(y) === k(x)) === i);
  return { spotify: uniq(spotify, (x) => x.id), sketchfab: [...new Set(sketchfab)] };
}

async function oembed(url, fetchFn) {
  try {
    const res = await fetchFn(url, { signal: AbortSignal.timeout(8000) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/**
 * Soma Audio e Modelo3D à superfície a partir dos links da fonte (o primeiro de cada provedor). Sem oEmbed (vídeo
 * removido, privado, rede fora), não entra. Superfície inalterada se nada muda.
 */
export async function withEmbeds(surface, html, fetchFn = fetch) {
  const { spotify, sketchfab } = embedIds(html);
  if (!spotify.length && !sketchfab.length) return surface;
  const blocks = surfaceBlocks(surface);
  const novos = [];
  if (spotify[0] && !blocks.some((b) => b.component === 'Audio')) {
    const { tipo, id } = spotify[0];
    const o = await oembed(`https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/${tipo}/${id}`)}`, fetchFn);
    if (o?.title) novos.push({ component: 'Audio', provedor: 'spotify', tipo, midia: id, titulo: o.title, ...(o.provider_name ? { autor: o.provider_name } : {}), ...(o.thumbnail_url ? { capa: o.thumbnail_url } : {}) });
  }
  if (sketchfab[0] && !blocks.some((b) => b.component === 'Modelo3D')) {
    const id = sketchfab[0];
    const o = await oembed(`https://sketchfab.com/oembed?url=${encodeURIComponent(`https://sketchfab.com/models/${id}`)}`, fetchFn);
    if (o?.title) novos.push({ component: 'Modelo3D', provedor: 'sketchfab', midia: id, titulo: o.title, ...(o.author_name ? { autor: o.author_name } : {}), ...(o.thumbnail_url ? { capa: o.thumbnail_url } : {}) });
  }
  if (!novos.length) return surface;
  return buildSurface([...blocks, ...novos]) ?? surface;
}
