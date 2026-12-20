// Vídeo e imagens da reportagem original (Douglas, 17/12: matéria do Polygon sobre o Winterfest do Fortnite saiu sem o
// YouTube e sem as imagens que a fonte tinha). Só o código escolhe a mídia, nunca a IA.
// - Vídeo: YouTube embutido no corpo da fonte entra como bloco Trailer mesmo quando a notícia não é "de trailer", desde
//   que o título do vídeo (oEmbed oficial) traga o assunto da matéria.
// - Imagens: as do corpo da fonte (<figure>/<img> do <article>) são copiadas para o nosso R2 (img.popcrash.com.br,
//   nunca hotlink) e entram na Galeria, na frente das outras, com o crédito da legenda da fonte + "via <site>".
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { buildSurface, surfaceBlocks, youtubeIds } from './a2ui.mjs';
import { matchesSubject, searchTrailer } from './trailer.mjs';
import { isPublicHttps } from './safe-url.mjs';
import { semInvisiveis } from './texto.mjs';

const MAX_IMAGENS = 6;
const MIN_LARGURA = Number(process.env.FONTE_MIN_LARGURA || 700);
const MAX_BYTES = 12 * 1024 * 1024;
const LARGURA_SALVA = 1600;
// Logo, avatar, ícone, selo, anúncio, pixel: não é imagem da reportagem.
const NAO_E_FOTO = /(avatar|author|autor|logo|icon|favicon|sprite|badge|placeholder|blank|pixel|spacer|emoji|gravatar|\/ads?\/|doubleclick|newsletter|sponsor)/i;

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
const decode = (s = '') => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e) => {
  if (e[0] === '#') {
    const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : all;
  }
  return ENT[e.toLowerCase()] ?? all;
});
const texto = (s = '') => decode(semInvisiveis(String(s)).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const attr = (tag, nome) => {
  const m = tag.match(new RegExp(`\\s${nome}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'));
  return m ? decode(m[2] ?? m[3] ?? '') : '';
};

// Corpo da reportagem: o <article> (o maior, quando há vários), sem script/estilo, cabeçalho, rodapé e laterais.
export function corpoDaFonte(html = '') {
  const limpo = String(html).replace(/<(script|style|template|svg)\b[\s\S]*?<\/\1>/gi, ' ');
  const arts = limpo.match(/<article\b[\s\S]*?<\/article>/gi) || [];
  const corpo = arts.sort((a, b) => b.length - a.length)[0] || limpo;
  return corpo.replace(/<(header|footer|aside|nav|form)\b[\s\S]*?<\/\1>/gi, ' ');
}

// Maior candidato do srcset ("url 1200w, url 2x"); sem srcset, data-src/src.
function melhorSrc(tag) {
  const set = attr(tag, 'srcset') || attr(tag, 'data-srcset');
  const cands = set.split(/,\s+(?=\S)/).map((p) => {
    const [url, d = ''] = p.trim().split(/\s+/);
    const w = /^\d+w$/.test(d) ? Number(d.slice(0, -1)) : /^[\d.]+x$/.test(d) ? Number(d.slice(0, -1)) * 1000 : 0;
    return { url, w };
  }).filter((c) => c.url);
  const max = cands.sort((a, b) => b.w - a.w)[0];
  return { url: max?.url || attr(tag, 'data-src') || attr(tag, 'data-lazy-src') || attr(tag, 'src'), largura: Number(attr(tag, 'width')) || max?.w || 0 };
}

// "Image: Epic Games" / "Photo: Fulano/Getty" / "Imagem: X" no fim da legenda vira crédito; o resto, legenda.
const CREDITO = /(?:^|[\s.—–-])(?:image|images|photo|photos|screenshot|screenshots|imagem|imagens|foto|fotos|captura|cr[eé]dito|credit|source|fonte)\s*(?:credit)?\s*:\s*([^.]{2,80})\.?\s*$/i;
function legendaECredito(cap = '') {
  const t = texto(cap);
  const m = t.match(CREDITO);
  if (!m) return { legenda: t, credito: '' };
  return { legenda: t.slice(0, m.index).trim().replace(/[\s|—–-]+$/, ''), credito: m[1].trim() };
}

export const nomeDoSite = (link = '') => {
  try {
    const partes = new URL(link).hostname.split('.').filter((p) => !/^(www|m|news|br|amp)$/i.test(p));
    const base = partes[0] || 'fonte';
    return base.charAt(0).toUpperCase() + base.slice(1);
  } catch { return 'fonte'; }
};

// Candidatos a foto: <img> de cada <figure> (com a legenda) e <img> solto (só com largura declarada grande).
function candidatos(html) {
  const corpo = corpoDaFonte(html).replace(/<\/?noscript\b[^>]*>/gi, ' ');
  const figuras = (corpo.match(/<figure\b[\s\S]*?<\/figure>/gi) || [])
    .map((f) => ({ tag: f.match(/<img\b[^>]*>/i)?.[0] || '', cap: f.match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i)?.[1] || '' }));
  const soltas = (corpo.replace(/<figure\b[\s\S]*?<\/figure>/gi, ' ').match(/<img\b[^>]*>/gi) || []).map((tag) => ({ tag, cap: '', solta: true }));
  return [...figuras, ...soltas].filter((c) => c.tag);
}

const absoluta = (src, link) => {
  if (!src || /^data:/i.test(src)) return '';
  try { return new URL(src, link || undefined).toString(); } catch { return ''; }
};

// URL https pública da foto, ou '' quando é ícone/logo/avatar, pequena ou sem largura (img solto).
function urlDaFoto({ tag, solta }, link) {
  const { url: src, largura } = melhorSrc(tag);
  const url = absoluta(src, link);
  if (!url || !isPublicHttps(url) || /\.(svg|gif)(\?|$)/i.test(url)) return '';
  if (NAO_E_FOTO.test(url) || NAO_E_FOTO.test(attr(tag, 'class'))) return '';
  const pequena = largura ? largura < MIN_LARGURA : solta;
  return pequena ? '' : url;
}

/** Imagens do corpo da fonte: [{ url, alt, legenda, credito }] (URL absoluta https), sem repetir, até MAX_IMAGENS. */
export function imagensDaFonte(html = '', link = '') {
  const vistos = new Set();
  const out = [];
  for (const c of candidatos(html)) {
    const url = urlDaFoto(c, link);
    const chave = url.split('?')[0];
    if (!url || vistos.has(chave)) continue;
    vistos.add(chave);
    const { legenda, credito } = legendaECredito(c.cap);
    out.push({ url, alt: texto(attr(c.tag, 'alt')) || legenda, legenda, credito });
  }
  return out.slice(0, MAX_IMAGENS);
}

/**
 * Primeiro vídeo do YouTube do corpo da fonte cujo título traz o assunto (oEmbed oficial, sem chave).
 * Sem a exigência de "trailer" no título: a reportagem pode trazer gameplay, anúncio ou vídeo da atualização.
 */
// fetchFn(url) só recebe o endereço (fetchPublic usa o 2º argumento para contar redirecionamentos).
const fetchComPrazo = (url) => fetch(url, { signal: AbortSignal.timeout(10_000) });
export async function videoDaFonte(html, subjects, fetchFn = fetchComPrazo, max = 6) {
  const corpo = corpoDaFonte(html);
  // iframe lazy costuma guardar o endereço em atributo/JSON: procura no corpo e, sem nada, na página inteira.
  const ids = youtubeIds(corpo).length ? youtubeIds(corpo) : youtubeIds(String(html).slice(0, 3_000_000));
  for (const id of ids.slice(0, max)) {
    try {
      const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`;
      const res = await fetchFn(url);
      if (!res.ok) continue;
      const { title, author_name: author } = await res.json();
      if (typeof title === 'string' && matchesSubject(title, subjects)) {
        return { videoId: id, titulo: title.slice(0, 100), ...(author ? { canal: String(author).slice(0, 60) } : {}) };
      }
      console.log(`  [fonte-midia] vídeo recusado ${id}: "${title}"`);
    } catch (e) {
      console.log(`  [fonte-midia] oEmbed ${id}: ${e.message}`);
    }
  }
  return null;
}

/** Baixa (fetchImg confere host público), confere tamanho, converte para WebP e guarda no R2. URL nossa ou null. */
// Faixa/banner (muito larga) ou imagem quase lisa (fundo chapado com pouco detalhe, ex.: recorte de anúncio "ge skills"
// borrado no post do Homem-Aranha, 20/12): não é foto da reportagem.
export const MAX_PROPORCAO = 3;
export const MIN_ENTROPIA = Number(process.env.FONTE_MIN_ENTROPIA || 5);
export async function quaseVazia(img, width, height) {
  if (height && width / height > MAX_PROPORCAO) return true;
  const { entropy = 8 } = await img.clone().stats();
  return entropy < MIN_ENTROPIA;
}

export async function copiaImagem(url, { fetchImg, store }) {
  const res = await fetchImg(url);
  if (!res.ok) return null;
  const tipo = String(res.headers.get('content-type') || '');
  if (!/^image\/(jpeg|png|webp|avif)/i.test(tipo)) return null;
  if (Number(res.headers.get('content-length') || 0) > MAX_BYTES) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) return null;
  const img = sharp(buf, { limitInputPixels: 50_000_000 });
  const { width = 0, height = 0 } = await img.metadata();
  if (width < MIN_LARGURA) return null;
  if (await quaseVazia(img, width, height)) return null;
  const body = await img.resize({ width: Math.min(width, LARGURA_SALVA), withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  const key = `fonte/${createHash('sha256').update(buf).digest('hex').slice(0, 24)}.webp`;
  return store(key, body, 'image/webp');
}

// Troca a Galeria onde estiver (também dentro de abas/seções); sem Galeria, entra logo depois do Trailer.
function comGaleria(blocks, galeria) {
  let trocou = false;
  const troca = (b) => {
    if (b?.component === 'Galeria' && !trocou) {
      trocou = true;
      const juntas = [...galeria.imagens, ...(b.imagens || [])].filter((im, i, a) => a.findIndex((x) => x.url === im.url) === i).slice(0, 8);
      return { ...b, titulo: galeria.titulo, imagens: juntas };
    }
    return Array.isArray(b?.filhos) ? { ...b, filhos: b.filhos.map(troca) } : b;
  };
  const novos = blocks.map(troca);
  if (trocou) return novos;
  // Uma imagem só não forma Galeria (mínimo 2): vira Ilustração.
  if (galeria.imagens.length === 1) {
    const { legenda, ...imagem } = galeria.imagens[0];
    return [...novos, { component: 'Ilustracao', imagem, ...(legenda ? { legenda } : {}) }];
  }
  const i = novos.findIndex((b) => b.component === 'Trailer');
  return [...novos.slice(0, i + 1), galeria, ...novos.slice(i + 1)];
}

// Player próprio do site (ex.: Polygon/Valnet serve o trailer em .mp4 no player deles, sem YouTube na página).
export const temPlayerProprio = (html = '') => /<video\b[\s\S]{0,3000}?\.(mp4|m3u8)\b/i.test(String(html).slice(0, 3_000_000));

// Sem YouTube no corpo e com player próprio na fonte: trailer oficial do assunto no YouTube (canal oficial,
// título com trailer/teaser, conferido pelo oEmbed em searchTrailer). Nunca copia o vídeo do site.
// buscaFn: fetch comum (host fixo do YouTube; searchTrailer manda cabeçalhos no 2º argumento).
async function videoOficial(html, subjects, buscaFn) {
  if (!temPlayerProprio(html)) return null;
  for (const s of subjects.slice(0, 2)) {
    const v = await searchTrailer(s, buscaFn).catch(() => null);
    if (v) return v;
  }
  return null;
}

// Bloco Trailer com o vídeo da fonte (ou o oficial, quando a fonte usa player próprio), se ainda não tem um.
async function comVideo(blocks, html, subjects, fetchFn, buscaFn) {
  if (blocks.some((b) => b.component === 'Trailer')) return null;
  const nomes = subjects.filter(Boolean);
  const video = (await videoDaFonte(html, nomes, fetchFn).catch(() => null)) ?? (await videoOficial(html, nomes, buscaFn));
  return video && { blocks: [{ component: 'Trailer', ...video }, ...blocks], resumo: `vídeo ${video.videoId}` };
}

const imagemDaGaleria = (im, url, site, n, link) => ({
  url,
  // Página de origem: sem ela a foto não vira capa nem entra no banco (canPublish exige crédito e página).
  ...(/^https:\/\//.test(link || '') ? { pagina: link } : {}),
  alt: (im.alt || `Imagem da reportagem original (${n})`).slice(0, 120),
  credito: (im.credito ? `${im.credito} via ${site}` : site).slice(0, 120),
  licenca: 'Divulgação',
  ...(im.legenda ? { legenda: im.legenda.slice(0, 80) } : {}),
});

// Copia as fotos da fonte para o R2; pula as que a superfície já tem (rodar de novo não duplica).
// Juiz da imagem do corpo (20/12): a visão confere se é foto/arte do assunto e não anúncio, banner ou recorte.
// Sem juiz (opts.confere ausente) ou com o juiz fora do ar (erro), só valem os filtros de código.
async function aprovada(confere, url, im, log) {
  if (!confere) return true;
  try {
    const ok = await confere(url, im);
    if (!ok) log(`  [fonte-midia] imagem recusada pelo juiz: ${im.url}`);
    return ok;
  } catch (e) {
    // Juiz fora do ar: fica com os filtros de código (largura, banner, imagem lisa), não descarta às cegas.
    log(`  [fonte-midia] juiz fora do ar (${e.message}); imagem mantida pelos filtros de código: ${im.url}`);
    return true;
  }
}

async function copiaDaFonte(blocks, html, { link, store, fetchImg, log, confere }) {
  const site = nomeDoSite(link);
  const jaTem = new Set(JSON.stringify(blocks).match(/img\.popcrash\.com\.br\/fonte\/[0-9a-f]{24}\.webp/g) || []);
  const imagens = [];
  for (const im of imagensDaFonte(html, link)) {
    const url = await copiaImagem(im.url, { fetchImg, store }).catch((e) => log(`  [fonte-midia] imagem ${im.url}: ${e.message}`));
    if (url && !jaTem.has(url.replace(/^https:\/\//, '')) && (await aprovada(confere, url, im, log))) imagens.push(imagemDaGaleria(im, url, site, imagens.length + 1, link));
  }
  if (!imagens.length) return null;
  return { blocks: comGaleria(blocks, { component: 'Galeria', titulo: `Imagens da reportagem (${site})`.slice(0, 60), imagens }), resumo: `${imagens.length} imagem(ns)` };
}

/**
 * Soma à superfície o vídeo e as imagens da reportagem original. opts: { link, subjects, store(key, body, type),
 * fetchImg(url), fetchFn (oEmbed) }. Sem store (R2 fora), só o vídeo. Superfície inalterada se nada muda.
 */
export async function withFonteMidia(surface, html, opts = {}) {
  if (!html) return surface;
  const { link = '', subjects = [], store, fetchImg, fetchFn = fetchComPrazo, buscaFn = fetch, log = () => {}, confere } = opts;
  let blocks = surfaceBlocks(surface);
  const resumo = [];
  for (const passo of [
    () => comVideo(blocks, html, subjects, fetchFn, buscaFn),
    () => (store && fetchImg ? copiaDaFonte(blocks, html, { link, store, fetchImg, log, confere }) : null),
  ]) {
    const r = await passo();
    if (r) ({ blocks } = r);
    if (r) resumo.push(r.resumo);
  }
  if (!resumo.length) return surface;
  const novo = buildSurface(blocks);
  if (novo) log(`  [fonte-midia] ${resumo.join(', ')} de ${link}`);
  return novo ?? surface;
}
