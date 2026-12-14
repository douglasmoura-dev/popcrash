// Imagens que a própria matéria já mostra (Galeria e fotos do elenco montadas pelo código a partir da ficha
// validada) viram candidatas a capa antes da busca externa. Pedido do Douglas, 14/12: "essa matéria, cheia de
// imagem, poderia ter a foto de capa lá". Nada vem da IA: URL, crédito e licença são os que o código gravou.
// As candidatas passam pelo validador como qualquer outra (direito, resolução, enquadramento, visão).
import { splitContent, leaves } from '../a2ui.mjs';
import { candidate } from './contracts.mjs';

const SOURCE_BY_IMAGE_HOST = [
  [/(^|\.)image\.tmdb\.org$/, 'tmdb'],
  [/steamstatic\.com$/, 'steam'],
];
const sourceOfUrl = (u) => {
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

/**
 * Entidade da ficha e imagens da matéria como candidate().
 * @returns {{ entity: { name: string, kind: string } | null, candidates: import('./contracts.mjs').Candidate[] }}
 */
export function articleImages(content = '') {
  const all = leaves(splitContent(content).blocks);
  const ficha = all.find((b) => b.component in KIND_BY_FICHA);
  if (!ficha?.nome) return { entity: null, candidates: [] };
  const kind = KIND_BY_FICHA[ficha.component] || TITULO_KIND[ficha.tipo] || 'film';
  const entity = { name: ficha.nome, kind };
  // Galeria é montada com as imagens da ficha (gallery.mjs): título leva o nome da entidade, como na loja/catálogo.
  const imgs = all.filter((b) => b.component === 'Galeria').flatMap((b) => b.imagens || []);
  const seen = new Set();
  const candidates = imgs.map((i) => {
    const source = sourceOfUrl(i.url);
    if (!source || seen.has(i.url)) return null;
    seen.add(i.url);
    return candidate({ url: bigger(i.url), source, credit: i.credito, license: i.licenca, sourcePage: i.pagina || '', title: `${ficha.nome} — ${altSemNumero(i.alt)}`, query: ficha.nome });
  }).filter(Boolean);
  return { entity, candidates };
}

/** Adaptador que só devolve as imagens da matéria (vai antes dos adaptadores de busca). */
export const articleAdapter = (candidates) => ({ name: 'materia', search: async () => candidates });
