// Vitrine dos evals A2UI (#196-#200): cada caso de scripts/evals/a2ui-cases.json vira uma matéria completa, pelo
// mesmo caminho do fill-news (fallbacks do motor, validação contra a fonte, plano visual, superfície gravada e relida).
// Servida em /a2ui/vitrine/<id> só com A2UI_VITRINE=1 (local/eval); em produção a rota dá 404 e é noindex.
// Fixtures fictícias. Imagem de slot: os casos não chamam rede; VITRINE_IMAGEM é uma URL de host permitido que o
// script de screenshots (a2ui-shots.mjs) intercepta e serve com uma arte local.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSurface, withSurface } from '../a2ui.mjs';
import { planned } from './a2ui-eval.mjs';

export const VITRINE_IMAGEM = { url: 'https://img.popcrash.com.br/vitrine/arte-fixture.jpg', alt: 'Arte ilustrativa da vitrine (fixture)', credito: 'PopCrash (fixture)', licenca: 'Uso interno', width: 1600, height: 900 };

// Casos só da vitrine (precisam de imagem resolvida, que o eval sem rede não tem).
const hades = 'Hades II vendeu 1.000.000 de cópias no PC na primeira semana, segundo a Supergiant. "É o maior lançamento da história do estúdio", disse Amir Rao, diretor do estúdio. O game teve 300 mil jogadores simultâneos na Steam e 95% de avaliações positivas.';
const EXTRAS = [
  {
    id: 'vitrine-overlay', nicho: 'games', titulo: 'Hades II: cartões sobre a arte (overlay)', source: hades,
    conteudo: '<p>Hades II é o novo jogo da Supergiant.</p><p>O game teve 300 mil jogadores simultâneos na Steam e 95% de avaliações positivas. Amir Rao comemorou.</p><p>Mais contexto sobre o jogo.</p><p>Fim.</p>',
    blocos: [
      { component: 'Numeros', itens: [{ valor: '300 mil', rotulo: 'jogadores simultâneos' }, { valor: '95%', rotulo: 'avaliações positivas' }], apos: 2 },
      { component: 'Citacao', texto: 'É o maior lançamento da história do estúdio', autor: 'Amir Rao', cargo: 'diretor do estúdio', apos: 2, imagem: { pedido: { entidade: 'Hades II', tipo: 'game', enquadramento: 'keyart', alt: 'Arte de Hades II' } } },
    ],
  },
];

let cache;
const casos = () => (cache ??= [...JSON.parse(readFileSync(join(process.cwd(), 'scripts/evals/a2ui-cases.json'), 'utf8')), ...EXTRAS]);
export const vitrineIds = (prefixo = '') => casos().filter((c) => c.conteudo && c.id.startsWith(prefixo)).map((c) => c.id);

// Pedido de imagem vira a imagem da vitrine (no fill-news, quem resolve é o agente visual com crédito e licença).
const resolve = (surface) => ({ ...surface, createSurface: { ...surface.createSurface, components: surface.createSurface.components.map((c) => (c?.imagem?.pedido ? { ...c, imagem: VITRINE_IMAGEM } : c)) } });

export function materiaDoCaso(id) {
  const c = casos().find((x) => x.id === id);
  if (!c?.conteudo) return null;
  const surface = buildSurface(planned(c), c.source);
  return { id: c.id, nicho: c.nicho, titulo: c.titulo || `Vitrine: ${c.id}`, content: surface ? withSurface(c.conteudo, resolve(surface)) : c.conteudo };
}
