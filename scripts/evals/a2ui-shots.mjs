// Screenshots e checagens das matérias completas do eval A2UI (#198, #207), sem site no ar e sem banco:
// pega os casos de a2ui-cases.json com "shot": true, roda o mesmo caminho do fill-news (fallback do motor, validação
// contra a fonte, plano visual, superfície gravada e relida) e renderiza a matéria no servidor com os componentes reais
// do site (MateriaBody + globals.css). Depois, no Chrome (Playwright), desktop 1366px e celular 390px:
//   - sem rolagem lateral; todo SVG de gráfico com role="img" e aria-label; gráfico com tabela de dados no HTML;
//   - componentes esperados no HTML do servidor (inclusive painéis de Abas fechados); zero JS na página.
// Uso: npm i --no-save playwright && node scripts/evals/a2ui-shots.mjs  (EVAL_SHOTS=pasta, padrão eval-shots/a2ui)
import { register } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

register('./tsx-hooks.mjs', import.meta.url);
const { planned } = await import('./a2ui-eval.mjs');
const { buildSurface, withSurface, splitContent, leaves } = await import('../a2ui.mjs');
const { MateriaBody } = await import('../../src/components/A2uiBlocks.tsx');
const { renderContent } = await import('../../src/lib/render.tsx');
const { renderToStaticMarkup } = await import('react-dom/server');
const { createElement: h } = await import('react');

const OUT = process.env.EVAL_SHOTS || 'eval-shots/a2ui';
const ONLY = process.env.EVAL_CASO || '';
const cases = JSON.parse(await readFile(new URL('./a2ui-cases.json', import.meta.url), 'utf8')).filter((c) => c.shot && (!ONLY || c.id === ONLY));
const css = await readFile(new URL('../../src/app/globals.css', import.meta.url), 'utf8');

function pagina(c) {
  const surface = buildSurface(planned(c), c.source);
  const { blocks } = splitContent(withSurface(c.conteudo, surface));
  const corpo = renderToStaticMarkup(h(MateriaBody, { nodes: renderContent(c.conteudo), blocks, slug: c.id }));
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${c.id}</title><style>${css}</style></head>
<body><main class="container page"><article class="article"><header class="article-head"><h1 class="article-title">${c.id}</h1></header><div class="article-body">${corpo}</div></article></main></body></html>`;
  return { html, blocks, got: leaves(blocks).map((b) => b.component) };
}

let chromium;
try { ({ chromium } = await import('playwright')); } catch { throw new Error('instale o playwright: npm i --no-save playwright'); }
const browser = await chromium.launch({ channel: process.env.EVAL_CHROME_CHANNEL || 'chrome' }).catch(() => chromium.launch());
const VIEWPORTS = { desktop: { width: 1366, height: 900 }, celular: { width: 390, height: 844, isMobile: true, hasTouch: true } };
await mkdir(OUT, { recursive: true });

const report = [];
let falhas = 0;
for (const c of cases) {
  const { html, got } = pagina(c);
  await writeFile(join(OUT, `${c.id}.html`), html);
  const ssr = {
    componentes: c.esperado.every((k) => got.includes(k)),
    semScript: !/<script/i.test(html),
  };
  for (const [nome, vp] of Object.entries(VIEWPORTS)) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, hasTouch: vp.hasTouch, deviceScaleFactor: 1, javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    const info = await page.evaluate(() => {
      const svgs = [...document.querySelectorAll('.a2ui-grafico svg.a2ui-svg')];
      const graficos = [...document.querySelectorAll('.a2ui-grafico')];
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        svgRotulado: svgs.every((s) => s.getAttribute('role') === 'img' && (s.getAttribute('aria-label') || '').length > 10),
        // Todo gráfico tem os números em texto: tabela (dados, mapa de calor, custos) ou lista com os valores.
        dadosEmTexto: graficos.every((g) => g.querySelector('table, ol, ul.a2ui-pilha-lista')),
      };
    });
    const checks = { ...ssr, semRolagemLateral: !info.overflow, svgRotulado: info.svgRotulado, dadosEmTexto: info.dadosEmTexto };
    const fails = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
    if (fails.length) falhas++;
    await page.screenshot({ path: join(OUT, `${c.id}-${nome}.png`), fullPage: true });
    report.push({ caso: c.id, viewport: nome, componentes: got, checks });
    console.log(`${fails.length ? 'ERR' : 'OK '} ${c.id} ${nome}: ${got.join(', ')}${fails.length ? ` · falhou ${fails.join(', ')}` : ''}`);
    await ctx.close();
  }
}
await browser.close();
await writeFile(join(OUT, 'relatorio.json'), JSON.stringify(report, null, 2));
console.log(`${report.length - falhas}/${report.length} telas OK · screenshots em ${OUT}`);
process.exit(falhas ? 1 : 0);
