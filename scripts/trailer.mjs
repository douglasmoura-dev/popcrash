// Trailer do YouTube nas matérias de trailer/teaser (games, filmes, séries...).
// O vídeo vem da própria fonte (RSS ou página da matéria original); se a fonte não tiver, busca no YouTube
// e aceita só vídeo com "oficial/official" no título ou de canal oficial. Sempre confere pelo oEmbed (sem chave) que o título é
// trailer/teaser/prévia do assunto da matéria. Nunca usa id sugerido pela IA.
import { buildSurface, splitContent, surfaceBlocks, withSurface, youtubeIds } from './a2ui.mjs';
import { titulosDoTexto } from './gallery.mjs';

const TRAILER = /\b(trailers?|teasers?)\b/i;
export const isTrailerNews = (text = '') => TRAILER.test(String(text));
// No título do vídeo também vale prévia: estúdios chamam o teaser de "Sneak Peek", "First Look" etc.
const VIDEO_KIND = /\b(trailers?|teasers?|sneak peek|first look|pr[eé]via|primeiro olhar)\b/i;
const OFFICIAL = /\b(official|oficial)\b/i;
// Canal oficial (autor no oEmbed) também vale como oficial, mesmo sem a palavra no título.
const OFFICIAL_CHANNEL = /^(playstation|xbox|nintendo|prime video|netflix|hbo|disney|marvel|warner bros|universal pictures|sony pictures|paramount|ubisoft|ea|electronic arts|bandai namco|capcom|square enix|sega|bethesda|rockstar games|crunchyroll|apple tv|pixar|amazon mgm|20th century|a24|lionsgate)\b/i;
const isOfficial = (title, author) => OFFICIAL.test(title) || OFFICIAL_CHANNEL.test(String(author || '').trim());

// Assunto a partir do título da matéria quando a IA não responde: trecho antes de ":" e antes do primeiro
// verbo de manchete. Ex.: "Until Dawn 2 ganha trailer e data" -> "Until Dawn 2".
const HEADLINE_VERB = /^(ganha|ganham|tem|têm|recebe|recebem|anuncia|mostra|mostram|revela|chega|chegam|estreia|estreiam|lança|confirma|divulga|apresenta|traz|terá|vai|é|será|começa|começam|volta|voltam|inicia|iniciam)$/i;
export function titleSubject(title = '') {
  const head = String(title).split(/[:|–—]/)[0].trim().split(/\s+/);
  const cut = head.findIndex((w, i) => i > 0 && HEADLINE_VERB.test(w));
  return (cut > 0 ? head.slice(0, cut) : head).join(' ');
}

// Normaliza para comparar nomes: sem acento, minúsculo, só letras/números; romanos I-X viram número.
const ROMAN = { i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10' };
const STOP = new Set(['the', 'of', 'a', 'an', 'and', 'de', 'do', 'da', 'dos', 'das', 'e', 'o', 'os', 'as']);
const words = (s = '') =>
  String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean).map((w) => ROMAN[w] ?? w);

// Sigla no vídeo conta como o nome por extenso (GTA = Grand Theft Auto, COD = Call of Duty...).
function coveredByAcronym(need, have) {
  const covered = new Set();
  for (let i = 0; i < need.length; i++) {
    for (let j = i + 2; j <= need.length; j++) {
      if (have.has(need.slice(i, j).map((w) => w[0]).join(''))) for (let k = i; k < j; k++) covered.add(k);
    }
  }
  return covered;
}

// O título do vídeo precisa trazer o assunto da matéria (todas as palavras de algum dos nomes dados,
// aceitando sigla). Ex.: matéria de GTA 6 não aceita "The Witcher 4 ... Trailer" só porque a fonte citou o vídeo.
// Vários nomes = basta um bater; nome a mais nunca faz recusar.
export function matchesSubject(videoTitle, subjects) {
  const have = new Set(words(videoTitle));
  return (subjects || []).some((name) => {
    const all = words(name);
    const acronym = coveredByAcronym(all, have);
    const need = all.map((w, i) => [w, i]).filter(([w]) => !STOP.has(w));
    return need.length > 0 && need.every(([w, i]) => have.has(w) || acronym.has(i));
  });
}

// Primeiro vídeo cujo título no YouTube diz trailer/teaser e traz o assunto. fetchFn injetável para teste.
export async function pickTrailer(ids, subjects, fetchFn = fetch, max = 8, { official = false } = {}) {
  for (const id of (ids || []).slice(0, max)) {
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`;
    try {
      const res = await fetchFn(url, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) continue;
      const { title, author_name: author } = await res.json();
      // Canal com o nome do próprio título (ex.: canal "Fortnite") também conta como oficial.
      const ok = typeof title === 'string' && VIDEO_KIND.test(title) && matchesSubject(title, subjects) && (!official || isOfficial(title, author) || matchesSubject(String(author || ''), subjects));
      if (ok) return { videoId: id, titulo: title, ...(author ? { canal: String(author).slice(0, 60) } : {}) };
      console.log(`  [trailer] recusado ${id}: "${title}"`);
    } catch (e) {
      console.error(`  [trailer] oEmbed ${id}: ${e.message}`);
    }
  }
  return null;
}

// Busca no YouTube (página de resultados, sem chave) quando a fonte não traz o vídeo. Só vídeo "oficial".
export async function searchTrailer(subject, fetchFn = fetch, busca = subject) {
  if (!subject) return null;
  const url = `https://www.youtube.com/results?hl=pt-BR&gl=BR&search_query=${encodeURIComponent(`${busca} trailer oficial`)}`;
  try {
    const res = await fetchFn(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Accept-Language': 'pt-BR,pt;q=0.9' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      console.log(`  [trailer] busca no YouTube HTTP ${res.status}`);
      return null;
    }
    const ids = [...new Set([...(await res.text()).matchAll(/"videoId":"([A-Za-z0-9_-]{11})"/g)].map((m) => m[1]))];
    return pickTrailer(ids, [subject], fetchFn, 8, { official: true });
  } catch (e) {
    console.log(`  [trailer] busca no YouTube falhou: ${e.message}`);
    return null;
  }
}

// Vídeo da fonte primeiro; sem ele, busca no YouTube pelo assunto (subjects[0], nome limpo do tema).
export async function findTrailer(ids, subjects, fetchFn = fetch) {
  return (await pickTrailer(ids, subjects, fetchFn)) ?? searchTrailer(subjects?.find(Boolean), fetchFn);
}

// IDs do YouTube na página da matéria original. pageFetch deve conferir host público (SSRF).
export async function pageVideos(link, pageFetch) {
  try {
    const res = await pageFetch(link);
    if (!res.ok) {
      console.log(`  [trailer] fonte HTTP ${res.status}: ${link}`);
      return [];
    }
    return youtubeIds((await res.text()).slice(0, 3_000_000));
  } catch (e) {
    console.log(`  [trailer] fonte falhou (${e.message}): ${link}`);
    return [];
  }
}

const withTrailer = (video, blocks) =>
  buildSurface([{ component: 'Trailer', ...video }, ...blocks.filter((b) => b.component !== 'Trailer')]);

// Content já gravado ganha o Trailer no topo dos blocos (mantém os outros). null se já tem trailer.
export const hasTrailer = (content) => splitContent(content).blocks.some((b) => b.component === 'Trailer');

export function addTrailer(content, video) {
  if (hasTrailer(content)) return null;
  const { blocks } = splitContent(content);
  const surface = withTrailer(video, blocks);
  return surface ? withSurface(content, surface) : null;
}

// Superfície nova (da reescrita) com o Trailer no começo; sem vídeo, devolve a mesma.
export function surfaceWithTrailer(surface, video) {
  if (!video) return surface;
  return withTrailer(video, surfaceBlocks(surface)) ?? surface;
}

// Trailer gravado que não traz o assunto da matéria sai (correção de backfill antigo). null se nada muda.
export function dropWrongTrailer(content, subjects) {
  const { blocks } = splitContent(content);
  const t = blocks.find((b) => b.component === 'Trailer');
  if (!t || matchesSubject(t.titulo, subjects)) return null;
  return withSurface(content, buildSurface(blocks.filter((b) => b !== t)));
}

// Matéria com mais de um título (Douglas, 14/12: filme + jogo do Fortnite): trailer oficial de cada outro título em
// negrito no texto. Vídeo da fonte primeiro; sem ele, busca no YouTube (só oficial). Até 3, sem repetir vídeo.
// Nomes próprios do título da matéria ("... antes de chegar ao Fortnite" -> Fortnite) que também estão no texto:
// o 2º assunto nem sempre vem em negrito (post 281, 14/12). Países e cidades não são assunto de trailer.
const LUGARES = new Set(['brasil', 'eua', 'estados unidos', 'japao', 'europa', 'china', 'coreia', 'portugal', 'america latina', 'sao paulo', 'rio de janeiro']);
const semAcento = (s = '') => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function assuntosDoTitulo(titulo = '', content = '') {
  const texto = semAcento(String(content).replace(/<[^>]+>/g, ' '));
  return [...String(titulo).matchAll(/(?:^|[\s(])((?:[A-ZÀ-Ú0-9][\p{L}\p{N}'’-]*)(?:[:\s]+(?:d[aeo]s?\s+)?[A-ZÀ-Ú0-9][\p{L}\p{N}'’-]*)*)/gu)]
    .map((m) => m[1].trim())
    .filter((t, i) => t.length >= 3 && !(i === 0 && !/\s/.test(t) && /^[A-ZÀ-Ú][a-zà-ú]+$/.test(t) && t !== titulo.split(/\s/)[0]))
    .filter((t) => !LUGARES.has(semAcento(t)) && texto.includes(semAcento(t)));
}

// Anúncios de evento (#266, The Game Awards): "a Capcom mostrou o primeiro trailer de Resident Evil 10, previsto para
// 2027" vira { titulo, quem, data }. Só o que o texto diz; data só quando a frase dá ("previsto para", "chega em").
const ANUNCIO = /\b(?:a|o)\s+([A-ZÀ-Ú][\p{L}\p{N}&.-]*(?:\s+[A-ZÀ-Ú][\p{L}\p{N}&.-]*){0,2})\s+(?:anunciou|revelou|mostrou|apresentou|exibiu|estreou)\s+(?:o\s+|a\s+|um\s+|uma\s+)?(?:(?:primeiro|novo|nova|último)\s+)?(?:(?:trailer|teaser|gameplay|vídeo)\s+(?:de|do|da)\s+)?([A-ZÀ-Ú0-9][\p{L}\p{N}'’:-]*(?:(?:\s+(?:of|the|and|d[aeo]s?))?\s+[A-ZÀ-Ú0-9][\p{L}\p{N}'’:-]*){0,5})/u;
const DATA_ANUNCIO = /\b(?:previst[oa]s?\s+para|chega(?:rá)?\s+(?:em|a)|lançamento\s+(?:em|para)|estreia\s+(?:em|para)|com estreia em|sai\s+em)\s+((?:\d{1,2}\s+de\s+)?(?:janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)?(?:\s+de\s+)?\d{4}|(?:janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro))/iu;
export function anunciosDoTexto(content = '') {
  const texto = String(content).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const out = [];
  // Frases cortadas em 400 caracteres e texto em 60 mil: as regex rodam só sobre trechos curtos (ReDoS).
  for (const f of texto.slice(0, 60_000).split(/(?<=[.!?])\s+/).map((x) => x.slice(0, 400))) {
    const m = f.match(ANUNCIO);
    if (!m) continue;
    const titulo = m[2].replace(/\s+(?:para|no|na|em|durante)$/i, '').trim();
    if (titulo.length < 3 || out.some((a) => semAcento(a.titulo) === semAcento(titulo))) continue;
    const data = f.match(DATA_ANUNCIO)?.[1]?.trim() || '';
    out.push({ titulo: titulo.slice(0, 40), quem: m[1].trim().slice(0, 40), ...(data ? { data: data.slice(0, 40) } : {}) });
  }
  return out.slice(0, 5);
}

export async function outrosTrailers(content, principal, ids = [], fetchFn = fetch, { max = 3, tentativas = 6, titulo = '' } = {}) {
  if (!principal?.videoId) return [];
  const doPrincipal = (t) => matchesSubject(principal.titulo, [t]) || (principal.rotulo && matchesSubject(principal.rotulo, [t]));
  const anuncios = anunciosDoTexto(content);
  const doAnuncio = (t) => anuncios.find((a) => semAcento(a.titulo) === semAcento(t));
  // Matéria de evento com 2+ anúncios: cada anúncio vira uma aba (até 5), antes dos outros títulos.
  if (anuncios.length >= 2) max = Math.max(max, Math.min(5, anuncios.length));
  const candidatos = [...anuncios.map((a) => a.titulo), ...titulosDoTexto(content), ...assuntosDoTitulo(titulo, content)]
    .filter((t, i, a) => a.findIndex((x) => semAcento(x) === semAcento(t)) === i);
  const titulos = candidatos.filter((t) => !doPrincipal(t)).slice(0, tentativas);
  const contexto = principal.rotulo || '';
  const out = [];
  for (const t of titulos) {
    if (out.length >= max) break;
    // Colaboração (filme x jogo): busca com o assunto principal junto acha o trailer da parceria; depois, sozinho.
    const v = (await pickTrailer(ids, [t], fetchFn))
      ?? (contexto ? await searchTrailer(t, fetchFn, `${t} ${contexto}`) : null)
      ?? (await searchTrailer(t, fetchFn));
    const a = doAnuncio(t);
    if (v && v.videoId !== principal.videoId && !out.some((o) => o.videoId === v.videoId)) out.push({ ...v, rotulo: t, ...(a ? { quem: a.quem, ...(a.data ? { data: a.data } : {}) } : {}) });
  }
  return out;
}

// Junta os outros trailers no bloco Trailer da superfície (o site mostra em abas). Sem Trailer ou sem outros, igual.
export function surfaceComOutrosTrailers(surface, outros, rotulo = '') {
  const blocks = surfaceBlocks(surface);
  const t = blocks.find((b) => b.component === 'Trailer');
  if (!t || !outros?.length) return surface;
  const novo = { ...t, ...(rotulo && !t.rotulo ? { rotulo } : {}), outros };
  return buildSurface(blocks.map((b) => (b === t ? novo : b))) ?? surface;
}

// Nome da aba do trailer principal: o título em negrito que o vídeo traz; senão, o assunto dado.
export const rotuloDoPrincipal = (content, video, reserva = '') =>
  (titulosDoTexto(content).find((t) => matchesSubject(video?.titulo || '', [t])) || reserva).slice(0, 40);

// Imagem de capa oficial de cada trailer (thumbnail que o canal publicou no YouTube; nunca quadro extraído do vídeo,
// que os termos do YouTube não permitem). maxresdefault (1280x720) só existe em parte dos vídeos: confere antes.
export async function imagensDosTrailers(videos, fetchFn = fetch) {
  const out = [];
  for (const v of videos || []) {
    const url = `https://i.ytimg.com/vi/${v.videoId}/maxresdefault.jpg`;
    const ok = await fetchFn(url, { method: 'HEAD', signal: AbortSignal.timeout(8_000) }).then((r) => r.ok).catch(() => false);
    if (!ok) continue;
    const nome = v.rotulo || v.titulo;
    out.push({ url, alt: `Imagem do trailer de ${nome}`, legenda: nome, credito: `Divulgação / ${v.canal || 'canal oficial'}`, licenca: 'Divulgação', pagina: `https://youtu.be/${v.videoId}` });
  }
  return out;
}
