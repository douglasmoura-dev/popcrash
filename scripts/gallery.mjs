// Galeria das matérias (#77): montada pelo código (a IA nunca escolhe imagem).
// Matéria de vários filmes/séries (Douglas, 14/12): uma imagem oficial do TMDB de cada título em negrito no texto,
// com o nome na legenda; vale quando 3+ títulos batem no TMDB e substitui a galeria de um título só.
// Senão, pela ficha: jogo (FichaJogo) = capturas da Steam; filme/série/anime (FichaTitulo) = cenas do TMDB.
import { steamScreenshots, tmdbStills, tmdbImagemDoTitulo } from './official-art.mjs';
import { buildSurface, surfaceBlocks, leaves, stripSurface } from './a2ui.mjs';
import { paragraphs } from './visual-plan.mjs';

const MIN = 3;
const MAX_TITULOS = 8;
const NICHOS_TITULOS = new Set(['filmes', 'animes', 'cultura_pop']);

// Negrito que não é nome de obra (Douglas, 15/12: "5 de janeiro" virou busca de trailer e trouxe o Maui de Moana
// numa matéria de série): data, dia da semana, mês, ano, número/valor, plataforma de streaming ou canal.
const MESES = 'janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|january|february|march|april|may|june|july|august|september|october|november|december';
const DIAS = 'domingo|segunda|terca|quarta|quinta|sexta|sabado|monday|tuesday|wednesday|thursday|friday|saturday|sunday';
const PLATAFORMAS = 'disney|netflix|prime video|amazon prime video|amazon prime|max|hbo max|hbo|apple tv|globoplay|paramount|crunchyroll|star|youtube|twitch|steam|playstation|xbox|nintendo switch|game pass|playstation plus|ps plus|cinemas?|tv globo|globo|sbt|record|band|multishow|telecine|spotify';
const NAO_TITULO = [
  new RegExp(`^(dia )?\\d{1,2}(º|o)? (de )?(${MESES})( (de )?\\d{4})?$`),
  new RegExp(`^(${MESES})( (de )?\\d{4})?$`),
  new RegExp(`^(${DIAS})(-feira)?( \\(?\\d{1,2}(/\\d{1,2})?\\)?)?$`),
  new RegExp(`^(${PLATAFORMAS})\\+?$`),
  /^(hoje|amanha|ontem)$/,
];
const sem = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** true se o negrito pode ser nome de obra (não data, mês, dia, número ou plataforma). */
export function pareceTitulo(t = '') {
  const s = sem(String(t));
  if (!/\p{L}{2}/u.test(s.replace(/\d+/g, ''))) return false;
  if (/^(r\$|us\$|\$|€)|\d%|\d+ (mil|milhoes|milhao|bilhoes|bilhao)\b/.test(s)) return false;
  return !NAO_TITULO.some((re) => re.test(s));
}

/** Títulos em negrito no texto da matéria, na ordem, sem repetir. */
export function titulosDoTexto(html = '') {
  const vistos = new Set();
  return [...String(html).matchAll(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi)]
    .map((m) => m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim())
    .filter((t) => t.length >= 3 && t.length <= 80 && /\p{L}/u.test(t) && pareceTitulo(t))
    .filter((t) => !vistos.has(t.toLowerCase()) && vistos.add(t.toLowerCase()));
}

async function galeriaDeTitulos(content, buscar) {
  const titulos = titulosDoTexto(content).slice(0, MAX_TITULOS);
  if (titulos.length < MIN) return null;
  const imagens = [];
  for (const t of titulos) {
    const im = await buscar(t).catch(() => null);
    if (im && !imagens.some((x) => x.url === im.url || x.legenda === im.legenda)) imagens.push(im);
  }
  return imagens.length >= MIN ? { component: 'Galeria', titulo: 'Os títulos da matéria', imagens } : null;
}

// Galeria já gravada com imagens de um título só (mesmo crédito).
const deUmTitulo = (g) => new Set(g.imagens.map((i) => i.credito)).size === 1;

const PADRAO = { steam: steamScreenshots, tmdb: tmdbStills, titulo: tmdbImagemDoTitulo };
/**
 * @param {any} surface
 * @param {{ steam?: (n: string) => Promise<any[]>, tmdb?: (n: string) => Promise<any[]>, titulo?: (n: string) => Promise<any> }} [fetchers]
 * @param {{ content?: string, niche?: string }} [ctx]
 */
export async function withGallery(surface, fetchers = PADRAO, { content = '', niche = '' } = {}) {
  const blocks = surfaceBlocks(surface);
  if (!blocks.length) return surface;
  const all = leaves(blocks);
  const atual = all.find((b) => b.component === 'Galeria');
  const multi = await trocaPorTitulos(blocks, atual, fetchers, content, niche);
  if (multi) return multi;
  return atual ? surface : (await galeriaDaFicha(blocks, all, fetchers)) ?? surface;
}

// Vários títulos no texto: troca a galeria de um título só (ou nenhuma) pela de títulos, se tiver mais imagens.
async function trocaPorTitulos(blocks, atual, fetchers, content, niche) {
  const elegivel = content && fetchers.titulo && (!niche || NICHOS_TITULOS.has(niche)) && (!atual || deUmTitulo(atual));
  if (!elegivel) return null;
  const multi = await galeriaDeTitulos(content, fetchers.titulo);
  const titulosAtuais = new Set((atual?.imagens || []).map((i) => i.credito)).size;
  if (!multi || multi.imagens.length <= titulosAtuais) return null;
  const apos = Number.isInteger(atual?.apos) ? { apos: atual.apos } : {};
  return buildSurface([...blocks.filter((b) => b.component !== 'Galeria'), { ...multi, ...apos }]);
}

// Pela ficha: jogo = capturas da Steam; filme/série/anime = cenas do TMDB.
async function galeriaDaFicha(blocks, all, fetchers) {
  const jogo = all.find((b) => b.component === 'FichaJogo');
  const ficha = jogo || all.find((b) => b.component === 'FichaTitulo');
  const buscar = jogo ? fetchers.steam : ficha && fetchers.tmdb;
  if (!buscar) return null;
  const imagens = await buscar(ficha.nome).catch(() => []);
  if (imagens.length < MIN) return null;
  return buildSurface([...blocks, { component: 'Galeria', titulo: `Imagens de ${ficha.nome}`, imagens }]);
}

// Imagens dos trailers oficiais (Douglas, 14/12): a capa de cada trailer entra na galeria, na frente das cenas de
// um título só (galeria de vários títulos do TMDB fica como está). Vira também opção de capa no /admin, que já
// oferece as imagens da matéria. imagens = saída de imagensDosTrailers (trailer.mjs).
// REFAZER: Trailer, Galeria e Ilustracao já gravados voltam como estão (só código). Os que vieram de um negrito que
// não é título (data, plataforma, valor; ex. "5 de janeiro" trouxe o Maui de Moana) saem antes de replanejar.
const imagemDeTitulo = (im) => !im?.legenda || !/(^|\.)ytimg\.com\//.test(im.url || '') || pareceTitulo(im.legenda);
export function semTitulosRuins(blocks = []) {
  return blocks.flatMap((b) => {
    if (b?.component === 'Ilustracao') return b.legenda && !pareceTitulo(b.legenda) ? [] : [b];
    if (b?.component === 'Trailer' && Array.isArray(b.outros)) {
      const outros = b.outros.filter((o) => !o?.rotulo || pareceTitulo(o.rotulo));
      if (outros.length === b.outros.length) return [b];
      const { outros: _, ...resto } = b;
      return [outros.length ? { ...resto, outros } : resto];
    }
    if (b?.component === 'Galeria' && Array.isArray(b.imagens)) {
      const imagens = b.imagens.filter(imagemDeTitulo);
      if (imagens.length === b.imagens.length) return [b];
      return imagens.length >= 2 ? [{ ...b, imagens }] : [];
    }
    return [b];
  });
}

export function comImagensDosTrailers(surface, imagens = []) {
  const blocks = surfaceBlocks(surface);
  if (!blocks.length || !imagens.length) return surface;
  const atual = leaves(blocks).find((b) => b.component === 'Galeria');
  if (atual && !deUmTitulo(atual)) return surface;
  const todas = [...imagens, ...(atual?.imagens || [])].filter((im, i, a) => a.findIndex((x) => x.url === im.url) === i).slice(0, 8);
  if (todas.length < 2) return surface;
  const titulo = imagens.length >= 2 ? 'Imagens dos trailers' : atual?.titulo || 'Imagens';
  const galeria = { component: 'Galeria', titulo, imagens: todas, ...(Number.isInteger(atual?.apos) ? { apos: atual.apos } : {}) };
  return buildSurface([...blocks.filter((b) => b.component !== 'Galeria'), galeria]) ?? surface;
}

// Imagens no meio do texto (Douglas, 14/12: "imagens ilustrando a matéria, não só capa"): cada imagem da galeria
// que tem legenda (título do assunto) vai para logo depois do 1º parágrafo que cita esse título, uma por parágrafo,
// até 4. O que sobra continua na galeria; galeria com menos de 2 imagens some. Sem título no texto, nada muda.
const semAcento = (s = '') => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function comIlustracoes(surface, content = '') {
  const blocks = surfaceBlocks(surface);
  const galeria = blocks.find((b) => b.component === 'Galeria');
  if (!galeria || blocks.some((b) => b.component === 'Ilustracao')) return surface;
  const paras = paragraphs(stripSurface(content));
  const usados = new Set();
  const ilustracoes = [];
  for (const im of galeria.imagens) {
    if (ilustracoes.length >= 4 || !im.legenda || im.legenda.length < 3) continue;
    const at = paras.findIndex((p) => p.includes(semAcento(im.legenda)));
    if (at < 0 || usados.has(at)) continue;
    usados.add(at);
    ilustracoes.push({ component: 'Ilustracao', imagem: im, legenda: im.legenda, apos: at + 1 });
  }
  if (!ilustracoes.length) return surface;
  const fora = new Set(ilustracoes.map((i) => i.imagem.url));
  const resto = galeria.imagens.filter((im) => !fora.has(im.url));
  const novos = blocks.filter((b) => b !== galeria);
  if (resto.length >= 2) novos.push({ ...galeria, imagens: resto });
  return buildSurface([...novos, ...ilustracoes]) ?? surface;
}
