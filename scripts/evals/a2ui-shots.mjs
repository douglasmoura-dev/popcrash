// Screenshots desktop e celular das matérias completas (fixtures de articles.json), renderizadas no servidor com os
// mesmos componentes do site (MateriaBody/A2uiBlocks), sem banco e sem rede. Confere, sem JS: blocos no HTML,
// sem rolagem lateral, imagens com alt, cada bloco visível com altura > 0. Serve para revisar #196-#206 antes do merge
// (o page-eval.mjs faz o mesmo contra o site no ar depois do deploy).
//   node scripts/evals/a2ui-shots.mjs [id ...]   (padrão: fixtures com blocos; EVAL_SHOTS pasta, padrão eval-shots/a2ui)
//   Precisa do playwright (npm i -g playwright) e do Chrome.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { register } from './tsx-loader.mjs';

await register();
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const OUT = process.env.EVAL_SHOTS || join(ROOT, 'eval-shots', 'a2ui');
const ids = process.argv.slice(2);
const { createElement: h } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { MateriaBody } = await import('../../src/components/A2uiBlocks.tsx');
const all = JSON.parse(await readFile(new URL('./articles.json', import.meta.url), 'utf8'));
const items = all.filter((i) => !i.ruim && (ids.length ? ids.includes(i.id) : i.blocks?.length));

// CSS do site compilado pelo Tailwind do projeto (mesmo globals.css da Vercel).
await mkdir(OUT, { recursive: true });
const css = join(OUT, 'site.css');
execFileSync(join(ROOT, 'node_modules/.bin/tailwindcss'), ['-i', join(ROOT, 'src/app/globals.css'), '-o', css], { cwd: ROOT, stdio: 'ignore' });

// Parágrafos de topo como o renderContent do site (aqui sem links de tags).
const nodes = (html) => [...html.matchAll(/<(p|h2|h3|ul|ol)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m, i) => h(m[1], { key: i, dangerouslySetInnerHTML: { __html: m[2] } }));
const page = (i) => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${i.title}</title><link rel="stylesheet" href="site.css"></head>
<body><main class="container page"><article class="article"><header class="article-head"><h1>${i.title}</h1><p class="lead">${i.excerpt}</p></header>
${renderToStaticMarkup(h(MateriaBody, { nodes: nodes(i.html), blocks: i.blocks, slug: i.id }))}</article></main></body></html>`;

let chromium;
// Playwright do projeto ou o global (npm i -g playwright).
try { ({ chromium } = await import('playwright')); } catch {
  try {
    const { createRequire } = await import('node:module');
    ({ chromium } = createRequire(join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'noop.js'))('playwright'));
  } catch { throw new Error('instale o playwright: npm i -g playwright'); }
}
const browser = await chromium.launch({ channel: process.env.EVAL_CHROME_CHANNEL || 'chrome' }).catch(() => chromium.launch());
const VIEWPORTS = { desktop: { width: 1366, height: 860 }, celular: { width: 390, height: 844, isMobile: true, hasTouch: true } };
const report = [];
for (const i of items) {
  const file = join(OUT, `${i.id}.html`);
  await writeFile(file, page(i));
  for (const [vp, opts] of Object.entries(VIEWPORTS)) {
    const ctx = await browser.newContext({ viewport: { width: opts.width, height: opts.height }, isMobile: opts.isMobile, hasTouch: opts.hasTouch, javaScriptEnabled: false });
    const p = await ctx.newPage();
    await p.goto(`file://${file}`);
    const checks = await p.evaluate((n) => {
      const blocos = [...document.querySelectorAll('.a2ui')];
      return {
        blocos_no_html: blocos.length === n,
        blocos_visiveis: blocos.every((b) => b.getBoundingClientRect().height > 0),
        // O site esconde o excesso lateral no body: confere também se algum bloco passa da largura da tela.
        sem_rolagem_lateral: document.documentElement.scrollWidth <= window.innerWidth + 1 && blocos.every((b) => b.getBoundingClientRect().right <= window.innerWidth + 1),
        imagens_com_alt: [...document.images].every((im) => im.alt.trim().length > 0),
      };
    }, i.blocks.length);
    await p.screenshot({ path: join(OUT, `${i.id}-${vp}.png`), fullPage: true });
    await ctx.close();
    const fails = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
    report.push({ id: i.id, vp, checks });
    console.log(`${fails.length ? 'ERR' : 'OK '} ${i.id} ${vp}${fails.length ? `: falhou ${fails.join(', ')}` : ''}`);
  }
}
await browser.close();
await writeFile(join(OUT, 'relatorio.json'), JSON.stringify(report, null, 2));
process.exit(report.every((r) => Object.values(r.checks).every(Boolean)) ? 0 : 1);
