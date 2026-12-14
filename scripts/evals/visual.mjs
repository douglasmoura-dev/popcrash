// Checagens "Visual First" de uma matéria sem IA: o que o leitor vê antes de ler.
// Cada checagem devolve true/false; só entram as que se aplicam à matéria.
import { MIN_COVER_WIDTH } from '../image-size.mjs';
import { isTrailerNews, hasTrailer, titleSubject, matchesSubject } from '../trailer.mjs';
import { splitContent } from '../a2ui.mjs';

export const MULTI_PATHS = /\/(duplas|triplas)\/|\/capa-montada\?/;
// Heurística: título que cita 2 ou 3 nomes próprios ligados por vírgula, "e", "x" ou "vs" (ex.: "Embracer, EA e Ubisoft").
const NAME = String.raw`\p{Lu}[\p{L}\p{N}:'&.-]*(?:\s(?:\p{Lu}|\p{N})[\p{L}\p{N}:'&.-]*)*`;
// "Duna supera Oppenheimer", "Nintendo contra Sony" também contam (comparação entre dois nomes).
const SEP = String.raw`\s*(?:,|\se\s|\sx\s|\svs\.?\s|\s(?:supera|superam|contra|vence|vencem|enfrenta)\s(?:[a-zà-ú]+\s){0,3})\s*`;
const MULTI_TITLE = new RegExp(`${NAME}${SEP}${NAME}`, 'u');
// Quantas fotos a capa montada tem (0 = capa simples).
export function montageCount(url = '') {
  if (/\/triplas\//.test(url)) return 3;
  if (/\/duplas\//.test(url)) return 2;
  if (/\/capa-montada\?/.test(url)) { try { return new URL(url).searchParams.getAll('u').length; } catch { return 0; } }
  return 0;
}
// Verbo de comparação entre dois nomes, mesmo com palavras no meio ("Duna estreia com US$ 180 milhões e supera Oppenheimer").
const VERSUS_TITLE = new RegExp(`${NAME}[^.:;]{0,60}?\\s(?:supera|superam|contra|vence|vencem|enfrenta|desbanca)\\s(?:[a-zà-ú]+\\s){0,3}${NAME}`, 'u');
export const isMultiSubject = (title = '') => MULTI_TITLE.test(String(title)) || VERSUS_TITLE.test(String(title));
// Quantos nomes o título cita (2 ou 3), para conferir se a capa montada tem o mesmo número de fotos.
export function subjectCount(title = '') {
  const m = String(title).match(new RegExp(`${NAME}(?:${SEP}${NAME})+`, 'u'));
  return m ? Math.min(3, m[0].split(new RegExp(SEP, 'u')).length) : 1;
}

// Capa no padrão 1200x630 (1,9:1). Fora de 1,5 a 2,4 o recorte no site corta demais ou estica.
export const goodRatio = (w, h) => Boolean(w && h) && w / h >= 1.5 && w / h <= 2.4;

// Valor numérico de "1.400", "1400", "12,5", "12.5", "R$ 9.499" ou "US$ 1,2 milhão" (só o número).
export function parseNum(raw) {
  let t = String(raw).replace(/[^\d.,]/g, '');
  if (!/\d/.test(t)) return null;
  if (/^\d{1,3}([.,]\d{3})+$/.test(t) && !/^\d{1,3}[.,]\d{3}$/.test(t)) t = t.replace(/[.,]/g, ''); // 1.400.000
  else if (/^\d{1,3}\.\d{3}$/.test(t)) t = t.replace('.', ''); // 1.400 (milhar no padrão brasileiro)
  else t = t.replace(/\.(?=.*[.,])/g, '').replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

// Número do bloco aparece no texto, em qualquer escrita (1.400 = 1400; 12,5 = 12.5).
export function numberInText(value, text) {
  // Valor composto ("3120 x 1440", "Snapdragon 8 Gen 5"): cada número dele tem que estar no texto (#203).
  const partes = String(value).match(/\d[\d.,]*/g) || [];
  if (partes.length > 1 && /[^\d.,\s%]/.test(String(value))) return partes.every((p) => numberInText(p.replace(/[.,]$/, ''), text));
  const v = parseNum(value);
  if (v == null) return true;
  const plain = String(text).replace(/<[^>]+>/g, ' ');
  const nums = (plain.match(/\d[\d.,]*/g) || []).map((x) => parseNum(x.replace(/[.,]$/, ''))).filter((x) => x != null);
  return nums.some((n) => Math.abs(n - v) < 1e-9);
}

// Todos os valores numéricos dos blocos (Numeros, Barras, Tabela...), procurando "valor" e células em qualquer nível.
export function blockNumbers(blocks) {
  const out = [];
  const walk = (v, key) => {
    if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    // Valor calculado pelo código (#137: resto "Não detalhado", variação) não é número citado.
    else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => !v.calculado && k !== 'calculo' && k !== 'tendencia' && k !== 'variacao' && walk(x, k));
    else if ((key === 'valor' || key === 'celulas' || key === 'linhas') && /\d/.test(String(v))) out.push(String(v));
    else if ((key === 'antes' || key === 'depois') && typeof v === 'number') out.push(String(v));
  };
  blocks.filter((b) => b.component !== 'Trailer').forEach((b) => walk(b));
  return out;
}

export const hasCredit = (post) =>
  Boolean(post.cover_credit) || /<p><em>Imagem: [^<]+<\/em><\/p>\s*$/.test(String(post.content || '').replace(/<!--[\s\S]*?-->\s*$/, ''));

// ctx: width/height reais da capa (null = não mediu), usedBy (quantas outras matérias recentes usam a mesma capa),
// trailerTitle (título do vídeo no YouTube, null = não carregou), a2uiNiches.
/** @param {Record<string, any>} post @param {{ width?: number | null, height?: number | null, usedBy?: number, trailerTitle?: string | null, a2uiNiches?: string[] }} [ctx] */
export function visualChecks(post, { width = null, height = null, usedBy = 0, trailerTitle, a2uiNiches = ['games'] } = {}) {
  const url = String(post.cover_url || '');
  const { html, blocks } = splitContent(post.content || '');
  const multi = isMultiSubject(post.title);
  const montage = MULTI_PATHS.test(url);
  /** @type {Record<string, boolean>} */
  const checks = {
    capa: Boolean(url),
    capa_real: Boolean(url) && !url.includes('/fallback/'),
    capa_credito: !url || hasCredit(post),
    capa_unica: usedBy === 0,
  };
  if (width != null) checks.capa_1200px = width >= MIN_COVER_WIDTH;
  if (width != null && height != null) checks.capa_proporcao = goodRatio(width, height);
  if (multi) checks.capa_multipla = montage;
  if (multi && montage) checks.capa_multipla_qtd = montageCount(url) === subjectCount(post.title);
  if (isTrailerNews(`${post.title} ${post.excerpt || ''}`)) {
    checks.trailer = hasTrailer(post.content || '');
    if (checks.trailer && trailerTitle !== undefined) {
      checks.trailer_carrega = trailerTitle !== null;
      checks.trailer_certo = trailerTitle !== null && matchesSubject(trailerTitle, [titleSubject(post.title)].filter(Boolean));
    }
  }
  if (a2uiNiches.includes(post.niche)) {
    if (multi) checks.blocos_a2ui = blocks.some((b) => b.component !== 'Trailer');
    const nums = blockNumbers(blocks);
    if (nums.length) checks.a2ui_numeros_no_texto = nums.every((n) => numberInText(n, html));
  }
  return checks;
}

// Diversidade visual da home: capas distintas e categorias distintas entre as primeiras matérias.
export function homeDiversity(posts) {
  const covers = new Set(posts.map((p) => p.cover_url).filter(Boolean));
  const niches = new Set(posts.map((p) => p.niche).filter(Boolean));
  return {
    home_capas_distintas: posts.length === 0 || covers.size === posts.length,
    home_sem_generica: posts.every((p) => !String(p.cover_url || '').includes('/fallback/')),
    home_categorias: niches.size >= Math.min(3, posts.length),
  };
}
