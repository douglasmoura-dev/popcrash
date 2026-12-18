// Imagens que a própria matéria já mostra (Galeria e fotos do elenco montadas pelo código a partir da ficha
// validada) viram candidatas a capa antes da busca externa. Pedido do Douglas, 14/12: "essa matéria, cheia de
// imagem, poderia ter a foto de capa lá". Nada vem da IA: URL, crédito e licença são os que o código gravou.
// As candidatas passam pelo validador como qualquer outra (direito, resolução, enquadramento, visão).
import { splitContent, leaves, imagemResolvida } from '../a2ui.mjs';
import { candidate } from './contracts.mjs';

// Só hosts de fontes com direito conhecido. img.popcrash.com.br fica de fora: é capa montada ou arte genérica do R2
// (remontar uma montagem ou reaproveitar a genérica não melhora a capa).
const SOURCE_BY_IMAGE_HOST = [
  [/(^|\.)image\.tmdb\.org$/, 'tmdb'],
  [/steamstatic\.com$/, 'steam'],
  [/(^|\.)wikimedia\.org$/, 'commons'],
  [/(^|\.)pexels\.com$/, 'pexels'],
  [/(^|\.)unsplash\.com$/, 'unsplash'],
  [/(^|\.)(epicgames|unrealengine)\.com$/, 'epic'],
  [/(^|\.)(nintendo\.com|nintendo\.net)$/, 'nintendo'],
  [/(^|\.)(playstation\.com|playstation\.net)$/, 'playstation'],
  [/(^|\.)(xbox\.com|s-microsoft\.com|xboxlive\.com)$/, 'xbox'],
  [/(^|\.)anilist\.co$/, 'anilist'],
];
// Cópia no R2 das fotos do corpo da reportagem original (scripts/fonte-midia.mjs): o resto do img.popcrash segue fora.
export const FONTE_COPY = /^https:\/\/img\.popcrash\.com\.br\/fonte\/[0-9a-f]{24}\.webp$/;
export const sourceOfUrl = (u) => {
  if (FONTE_COPY.test(String(u))) return 'fonte';
  try {
    const host = new URL(u).hostname;
    for (const [re, s] of SOURCE_BY_IMAGE_HOST) if (re.test(host)) return s;
  } catch { /* URL inválida */ }
  return null;
};
// Galeria do TMDB grava w780 (leve no corpo); para capa pede a mesma imagem em w1280, do mesmo CDN.
const bigger = (u) => u.replace(/^(https:\/\/image\.tmdb\.org\/t\/p\/)w\d+\//, '$1w1280/');
// "Cena de X (2)": o número da foto não pode virar "sequência 2" na checagem de identidade.
const altSemNumero = (alt = '') => String(alt).replace(/\s*\(\d+\)\s*$/, '');
const KIND_BY_FICHA = { FichaJogo: 'game', FichaTitulo: null };
const TITULO_KIND = { filme: 'film', serie: 'series', série: 'series', anime: 'anime' };

// Toda imagem resolvida da matéria (Galeria, figuras, slots de Secao, páginas...), em qualquer nível dos blocos.
function* walk(v, depth = 0) {
  if (!v || typeof v !== 'object' || depth > 12) return;
  if (Array.isArray(v)) { for (const x of v) yield* walk(x, depth + 1); return; }
  if (typeof v.url === 'string' && v.credito) yield v;
  for (const [k, x] of Object.entries(v)) if (k !== 'url') yield* walk(x, depth + 1);
}

/**
 * Entidade da ficha e imagens da matéria como candidate().
 * Imagens da Galeria montada pela ficha levam o nome da ficha no título (como na loja/catálogo). As outras levam
 * só o alt: a identidade fica com o validador (texto e, na dúvida, visão), sem ganhar o nome do assunto de graça.
 * `current` = capa atual com crédito e página de origem: o diretor de arte pode reaproveitá-la na montagem.
 * `sourcePage` = link da reportagem original (posts.source_url): página das fotos copiadas da fonte que não a gravaram.
 * @returns {{ entity: { name: string, kind: string } | null, candidates: import('./contracts.mjs').Candidate[] }}
 */
export function articleImages(content = '', { current, sourcePage } = {}) {
  const blocks = splitContent(content).blocks;
  const all = leaves(blocks);
  const entity = fichaEntity(all);
  const galeria = new Set(entity ? all.filter((b) => b.component === 'Galeria').flatMap((b) => b.imagens || []) : []);
  const bag = collector(entity, /^https:\/\//.test(sourcePage || '') ? sourcePage : '');
  // Galeria primeiro (vem da ficha validada), depois as demais imagens na ordem da matéria e, por fim, a capa atual.
  for (const i of galeria) bag.add(i, true);
  for (const raw of walk(blocks)) if (!galeria.has(raw)) bag.add(resolved(raw), false);
  bag.add(currentAsImage(current), false);
  return { entity, candidates: bag.list };
}

function fichaEntity(all) {
  const ficha = all.find((b) => b.component in KIND_BY_FICHA && b.nome);
  if (!ficha) return null;
  return { name: ficha.nome, kind: KIND_BY_FICHA[ficha.component] || TITULO_KIND[ficha.tipo] || 'film' };
}

// Imagem resolvida (host permitido, alt, crédito, licença); ilustração de IA não vira capa de foto.
function resolved(raw) {
  const i = imagemResolvida(raw);
  return i && !i.ilustracao ? { ...i, pagina: i.pagina || raw.pagina } : null;
}

function currentAsImage(c) {
  if (!c?.url || !c.credit || !c.sourcePage) return null;
  return { url: c.url, alt: c.alt || 'capa atual da matéria', credito: c.credit, licenca: c.license || 'divulgação', pagina: c.sourcePage };
}

// Junta as candidatas sem repetir URL e só de fontes conhecidas.
function collector(entity, fontePage) {
  const seen = new Set();
  const list = [];
  const add = (i, fromGaleria) => {
    const source = i && sourceOfUrl(i.url);
    if (!source) return;
    const url = source === 'tmdb' ? bigger(i.url) : i.url;
    if (seen.has(url)) return;
    seen.add(url);
    const alt = altSemNumero(i.alt);
    list.push(candidate({
      url, source, credit: i.credito, license: i.licenca, sourcePage: i.pagina || (source === 'fonte' ? fontePage : ''),
      title: fromGaleria ? `${entity.name} — ${alt}` : alt, query: entity?.name || alt,
    }));
  };
  return { add, list };
}

/** Adaptador que só devolve as imagens da matéria (vai antes dos adaptadores de busca). */
export const articleAdapter = (candidates) => ({ name: 'materia', search: async () => candidates });

/**
 * Fotos que a matéria já mostra, no formato de capa antigo, para completar a capa múltipla (Douglas 15/12: "se já
 * existir foto na matéria pode usar"). Sem repetir as já escolhidas e sem banco de imagens (foto genérica).
 */
export function storyPhotos(content, found = []) {
  if (!content) return [];
  const have = new Set(found.map((c) => c.cover_url));
  return articleImages(content).candidates
    .filter((c) => !['pexels', 'unsplash'].includes(c.source) && !have.has(c.url))
    .map((c) => ({ cover_url: c.url, cover_credit: c.credit, cover_license: c.license, cover_source_url: c.sourcePage || null }));
}
