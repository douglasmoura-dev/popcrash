// #202 Áudio e 3D citados na fonte (Free First: decidido na geração, nunca por visita). Só provedores com player
// oficial embutível: Spotify (só faixa e álbum; podcast e playlist não entram) e Sketchfab (modelo). O link tem que estar no
// HTML da notícia original; título, autor e capa vêm do oEmbed oficial do provedor. A IA nunca escolhe mídia.
// Instagram (Douglas, 15/12): post público citado ou embutido na fonte é reproduzido na matéria (autor e legenda da
// página de embed oficial; o post aparece pelo embed oficial do Instagram).
import { buildSurface, surfaceBlocks, stripSurface, IG_SHORTCODE, SPOTIFY_TIPOS } from './a2ui.mjs';
import { corpoDaFonte } from './fonte-midia.mjs';
import { paragraphs } from './visual-plan.mjs';
import { socialIds, socialBlocos } from './social.mjs';

export function embedIds(html = '') {
  const t = String(html).replace(/\\\//g, '/');
  const spotify = [...t.matchAll(/open\.spotify\.com\/(?:embed\/)?(episode|track|show|album|playlist)\/([A-Za-z0-9]{22})/g)].map((m) => ({ tipo: m[1], id: m[2] }));
  const sketchfab = [...t.matchAll(/sketchfab\.com\/(?:models\/|3d-models\/[a-z0-9-]*-)([0-9a-f]{32})/g)].map((m) => m[1]);
  const uniq = (a, k) => a.filter((x, i) => a.findIndex((y) => k(y) === k(x)) === i);
  return { spotify: uniq(spotify, (x) => x.id), sketchfab: [...new Set(sketchfab)], instagram: instagramIds(t) };
}

// Posts (não perfis) do Instagram no HTML: link, blockquote do embed (data-instgrm-permalink) ou iframe /embed.
// instagram.com/<usuario>/p/<código> também vale. Reels viram "reel".
export function instagramIds(html = '') {
  const t = String(html).replace(/\\\//g, '/');
  const out = [];
  for (const m of t.matchAll(/instagram\.com\/(?:[A-Za-z0-9_.]{1,30}\/)?(p|reels?|tv)\/([A-Za-z0-9_-]+)/g)) {
    const tipo = m[1].startsWith('reel') ? 'reel' : m[1];
    if (IG_SHORTCODE.test(m[2]) && !out.some((x) => x.id === m[2])) out.push({ tipo, id: m[2] });
  }
  return out;
}

const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
const decodifica = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+|#39);/gi, (all, e) => {
  if (Object.hasOwn(ENTIDADES, e.toLowerCase())) return ENTIDADES[e.toLowerCase()];
  const n = e[0] === '#' ? (e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : NaN;
  return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : all;
});
const corta = (s, max) => (s.length <= max ? s : `${s.slice(0, max).replace(/\s+\S*$/, '')}…`);

/**
 * Autor e legenda da página de embed oficial (instagram.com/p/<código>/embed/captioned/). null = post removido ou
 * privado (o Instagram mostra "EmbedIsBroken"). Campos que não aparecem ficam de fora.
 */
export function instagramMeta(html = '') {
  const t = String(html);
  if (/EmbedIsBroken|EmbedBrokenMedia/.test(t)) return null;
  const autor = (t.match(/class="UsernameText"[^>]*>\s*([A-Za-z0-9_.]{1,30})\s*</)
    || t.match(/class="CaptionUsername"[^>]*>\s*([A-Za-z0-9_.]{1,30})\s*</)
    || t.match(/\\?"username\\?"\s*:\s*\\?"([A-Za-z0-9_.]{1,30})\\?"/))?.[1] || '';
  const bruto = t.match(/class="Caption"[^>]*>([\s\S]*?)<div class="CaptionComments"/)?.[1] || '';
  const legenda = corta(decodifica(bruto.replace(/<a[^>]*class="CaptionUsername"[\s\S]*?<\/a>/, ' ').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ').trim(), 280);
  return { ...(autor ? { autor } : {}), ...(legenda ? { legenda } : {}) };
}

const UA = 'Mozilla/5.0 (compatible; PopCrashBot/1.0; +https://popcrash.com.br)';
// Só entra post confirmado pela página de embed oficial (200 e não quebrado). Removido, privado, rede fora ou 429 =
// não entra agora (posts-admin instagram tenta de novo depois).
async function instagramBloco({ tipo, id }, fetchFn) {
  try {
    const res = await fetchFn(`https://www.instagram.com/${tipo}/${id}/embed/captioned/`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(8000) });
    const meta = res.ok ? instagramMeta(await res.text()) : null;
    if (!meta) console.log(`[instagram] ${tipo}/${id} sem confirmação (HTTP ${res.status}): fica de fora`);
    return meta && { component: 'Instagram', provedor: 'instagram', tipo, midia: id, ...meta };
  } catch (e) {
    console.log(`[instagram] ${tipo}/${id} sem confirmação (${e?.name || 'erro'}): fica de fora`);
    return null;
  }
}

// Parágrafo da matéria que fala do post (Instagram, rede social ou o @ do autor); sem isso, o bloco vai para o fim.
const FALA_DO_POST = /instagram|twitter|tiktok|reddit|bluesky|threads|tweet|redes? soci|publica[çc][ãa]o|postage|postou|publicou|perfil/;
function aposDoPost(content, autor) {
  const paras = paragraphs(stripSurface(content));
  const at = paras.findIndex((p) => (autor && p.includes(autor.toLowerCase())) || FALA_DO_POST.test(p));
  return at >= 0 ? { apos: at + 1 } : {};
}

async function oembed(url, fetchFn) {
  try {
    const res = await fetchFn(url, { signal: AbortSignal.timeout(8000) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

// Podcast (programa, episódio) e playlist são quase sempre do próprio site-fonte, linkados no menu, no rodapé ou no meio
// do texto (Douglas, 22/12: "O fim da espiadinha", do Tecnoblog, numa matéria sobre a Anatel). Só entra faixa ou álbum
// linkado no corpo da reportagem e com o nome citado no texto da nossa matéria.
const plano = (s = '') => ` ${decodifica(String(s).replace(/<[^>]+>/g, ' ')).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(' ')} `;
// "Faixa (feat. X)" e "Faixa - Remastered 2011" contam como "Faixa".
const nomeDaMusica = (s = '') => plano(String(s).replace(/\s*[([].*$/, '').replace(/\s+[-–—]\s.*$/, ''));

async function audioBloco(html, blocks, fetchFn, content) {
  if (blocks.some((b) => b.component === 'Audio')) return [];
  const texto = plano(content);
  for (const { tipo, id } of embedIds(corpoDaFonte(html)).spotify.filter((x) => SPOTIFY_TIPOS.has(x.tipo)).slice(0, 5)) {
    const o = await oembed(`https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/${tipo}/${id}`)}`, fetchFn);
    const nome = nomeDaMusica(o?.title);
    if (!nome.trim() || !texto.includes(nome)) {
      console.log(`[spotify] ${tipo}/${id} fora do assunto ou sem confirmação: "${o?.title || ''}"`);
      continue;
    }
    return [{ component: 'Audio', provedor: 'spotify', tipo, midia: id, titulo: o.title, ...(o.provider_name ? { autor: o.provider_name } : {}), ...(o.thumbnail_url ? { capa: o.thumbnail_url } : {}) }];
  }
  return [];
}
async function modelo3DBloco(sketchfab, blocks, fetchFn) {
  if (!sketchfab[0] || blocks.some((b) => b.component === 'Modelo3D')) return [];
  const id = sketchfab[0];
  const o = await oembed(`https://sketchfab.com/oembed?url=${encodeURIComponent(`https://sketchfab.com/models/${id}`)}`, fetchFn);
  return o?.title ? [{ component: 'Modelo3D', provedor: 'sketchfab', midia: id, titulo: o.title, ...(o.author_name ? { autor: o.author_name } : {}), ...(o.thumbnail_url ? { capa: o.thumbnail_url } : {}) }] : [];
}
async function instagramBlocos(instagram, blocks, fetchFn, content) {
  const jaTem = new Set(blocks.filter((b) => b.component === 'Instagram').map((b) => b.midia));
  const out = [];
  for (const ig of instagram.filter((x) => !jaTem.has(x.id)).slice(0, 2)) {
    const b = await instagramBloco(ig, fetchFn);
    if (b) out.push({ ...b, ...aposDoPost(content, b.autor) });
  }
  return out;
}

/**
 * Soma Audio, Modelo3D, Instagram e Social (X, Bluesky, TikTok, Reddit, Threads) à superfície a partir dos links da fonte. Sem confirmação do provedor (removido,
 * privado, rede fora), não entra. Superfície inalterada se nada muda.
 */
export async function withEmbeds(surface, html, fetchFn = fetch, content = '') {
  const { spotify, sketchfab, instagram } = embedIds(html);
  const temSocial = socialIds(html).length > 0;
  if (!spotify.length && !sketchfab.length && !instagram.length && !temSocial) return surface;
  const blocks = surfaceBlocks(surface);
  const novos = [
    ...await audioBloco(html, blocks, fetchFn, content),
    ...await modelo3DBloco(sketchfab, blocks, fetchFn),
    ...await instagramBlocos(instagram, blocks, fetchFn, content),
    ...(temSocial ? (await socialBlocos(html, blocks, fetchFn)).map((b) => ({ ...b, ...aposDoPost(content, b.autor) })) : []),
  ];
  if (!novos.length) return surface;
  return buildSurface([...blocks, ...novos]) ?? surface;
}
