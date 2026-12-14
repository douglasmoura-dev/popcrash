// Generative Article Engine (diretriz Free First): a IA propõe blocos; o motor valida contra a fonte, completa com
// o fallback determinístico (scripts/quant-extract.mjs), escolhe, posiciona e monta a superfície A2UI.
// Sem IA, sem rede: o mesmo código roda no fill-news e nos evals entre modelos.
import { buildSurface, validBlocks, numerosDaMateria, CODE_ONLY, splitContent, withSurface } from './a2ui.mjs';
import { CONTAINERS } from './a2ui-catalog.mjs';
import { planBlocks } from './visual-plan.mjs';
import { comFallback } from './quant-extract.mjs';
import { stripPhotos } from './cast-photos.mjs';
import { stripGeo } from './geo.mjs';
import { stripSlugs } from './watch-links.mjs';

const names = (list) => (Array.isArray(list) ? list : []).flatMap((b) => (CONTAINERS.has(b?.component) ? names(b.filhos) : [b?.component]))
  .filter((c) => typeof c === 'string');

/**
 * Plano visual na geração. blocos = o que a IA propôs ([] quando a IA falhou: só o fallback do motor).
 * @returns {{ surface: object|null, componentes: string[], fallbacks: string[], rejeitados: string[] }}
 */
export function planSurface(blocos, source, niche, content) {
  // Trailer e Galeria não vêm da IA: são postos pelo código (vídeo e imagens conferidos).
  const fromAi = (Array.isArray(blocos) ? blocos : []).filter((b) => b && !CODE_ONLY.has(b.component));
  const proposed = new Set(names(fromAi));
  const blocks = numerosDaMateria(validBlocks(stripGeo(stripSlugs(stripPhotos(comFallback(fromAi, { source, html: content })))), source), content);
  const surface = buildSurface(planBlocks(blocks, { niche, content }), source);
  const componentes = surface ? names(splitContent(withSurface('', surface)).blocks) : [];
  return {
    surface,
    componentes,
    // Componente que ficou no plano sem a IA ter proposto = veio do motor (fallback determinístico).
    fallbacks: componentes.filter((c) => !proposed.has(c)),
    rejeitados: [...proposed].filter((c) => !componentes.includes(c)),
  };
}

/** Compatível com o fill-news antigo: só a superfície. */
export const plannedSurface = (blocos, source, niche, content) => planSurface(blocos, source, niche, content).surface;
