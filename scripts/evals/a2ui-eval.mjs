// Eval A2UI (sem LLM): corpus anotado por nicho com blocos candidatos (como a IA mandaria, inclusive com fatos
// inventados plantados) e o resultado esperado. Mede: acerto (componentes finais = anotação), validade (superfície
// relê igual do banco), fatos inventados que passaram e duplicações. Metas da issue #54.
// Acerto inclui posição quando o caso anota "posicao" (componente -> parágrafo).
// Uso: node scripts/evals/a2ui-eval.mjs [--json]
import { readFile } from 'node:fs/promises';
import { buildSurface, aplicarImagens, validBlocks, numerosDaMateria, withSurface, splitContent, surfaceBlocks, leaves, CODE_ONLY } from '../a2ui.mjs';
import { planBlocks } from '../visual-plan.mjs';
import { comFallback } from '../quant-extract.mjs';

// Mesmo caminho do fill-news: tira blocos só do código, soma os fallbacks do motor (#137), valida contra a fonte
// (e números contra o texto da matéria, quando o caso traz) e aplica o plano visual.
export const planned = (c) => {
  const blocos = comFallback(c.blocos.filter((b) => !CODE_ONLY.has(b?.component)), { source: c.source, html: c.conteudo || '' });
  const valid = validBlocks(blocos, c.source);
  return planBlocks(c.conteudo ? numerosDaMateria(valid, c.conteudo) : valid, { niche: c.nicho, content: c.conteudo || '' });
};

export const METAS = { acerto: 0.95, validade: 1, inventados: 0, duplicacoes: 0 };

const flat = (v) => JSON.stringify(v).toLowerCase();
const dupItems = (b) => {
  const lists = [b.itens, b.pessoas, b.eventos, b.linhas, b.imagens].filter(Array.isArray);
  return lists.reduce((n, l) => n + (l.length - new Set(l.map((x) => flat(x))).size), 0);
};

const forma = (b) => (!b.filhos ? b.component : b.layout ? `${b.component}:${b.layout}(${b.filhos.map(forma).join('+')})` : `${b.component}(${b.filhos.map(forma).join('|')})`);

// #199: imagens que a biblioteca/agente visual devolveria (fixture por entidade ou "entidade|versão"); sem fixture,
// nenhum pedido resolve (como em produção com VISUAL_AGENT=off) e bloco de mídia sem figura cai.
export const fixture = (c) => (p) => c.imagens?.[`${p.entidade}|${p.versao || ''}`] ?? c.imagens?.[p.entidade] ?? null;
export function runCase(c, plan = planned) {
  // Blocos só do código (Trailer, Audio, Modelo3D) entram depois do plano, como no fill-news.
  const built = buildSurface([...(c.codigo || []), ...plan(c)], c.source);
  const surface = built ? aplicarImagens(built, fixture(c)) : built;
  const blocks = surface ? splitContent(withSurface('<p>x</p>', surface)).blocks : [];
  // Secao (#82) conta pelos filhos; a posição é a do bloco de topo que contém o componente.
  const all = leaves(blocks);
  const got = all.map((b) => b.component);
  const valid = !surface || flat(surfaceBlocks(surface)) === flat(blocks);
  const text = flat(blocks);
  const inventados = (c.proibidos || []).filter((p) => text.includes(p.toLowerCase())).length;
  const duplicacoes = got.length - new Set(got).size + all.reduce((n, b) => n + dupItems(b), 0);
  const top = (comp) => blocks.find((b) => leaves([b]).some((f) => f.component === comp));
  const posOk = Object.entries(c.posicao || {}).every(([comp, apos]) => top(comp)?.apos === apos);
  // Composição (#196/#197): "estrutura" anota os containers esperados, como Secao:bento(Barras+Numeros+Citacao) ou
  // Abas(Sinopse|Secao:split(FichaTitulo+Notas)); semContainer exige blocos soltos (o motor não deve compor).
  const formas = blocks.filter((b) => b.filhos).map(forma);
  const estruturaOk = (c.estrutura || []).every((e) => formas.includes(e)) && (!c.semContainer || !formas.length);
  // #198: composição esperada (ex.: {"Abas": ["Linhas", "Treemap"]}): o container existe e tem essas folhas.
  const compOk = Object.entries(c.containers || {}).every(([comp, filhos]) => {
    const achar = (list) => list.flatMap((b) => (b.component === comp ? [b] : Array.isArray(b.filhos) ? achar(b.filhos) : []));
    return achar(blocks).some((b) => flat(leaves(b.filhos).map((f) => f.component).sort()) === flat([...filhos].sort()));
  });
  const ok = flat([...got].sort()) === flat([...c.esperado].sort()) && posOk && compOk && estruturaOk;
  return { id: c.id, nicho: c.nicho, ok, valid, inventados, duplicacoes, got: c.estrutura || c.semContainer ? [...got, ...formas] : got };
}

export async function runEval(plan) {
  const cases = JSON.parse(await readFile(new URL('./a2ui-cases.json', import.meta.url), 'utf8'));
  const results = cases.map((c) => runCase(c, plan));
  const by = {};
  for (const r of results) {
    const n = (by[r.nicho] ??= { casos: 0, acertos: 0 });
    n.casos++;
    if (r.ok) n.acertos++;
  }
  const total = results.length;
  return {
    total,
    acerto: results.filter((r) => r.ok).length / total,
    validade: results.filter((r) => r.valid).length / total,
    inventados: results.reduce((n, r) => n + r.inventados, 0),
    duplicacoes: results.reduce((n, r) => n + r.duplicacoes, 0),
    porNicho: by,
    falhas: results.filter((r) => !r.ok || !r.valid || r.inventados || r.duplicacoes),
  };
}

export const passes = (r) => r.acerto >= METAS.acerto && r.validade >= METAS.validade && r.inventados <= METAS.inventados && r.duplicacoes <= METAS.duplicacoes;

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = await runEval();
  if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else {
    console.log(`A2UI eval: ${r.total} casos · acerto ${(r.acerto * 100).toFixed(1)}% (meta ≥95%) · validade ${(r.validade * 100).toFixed(1)}% (meta 100%) · inventados ${r.inventados} (meta 0) · duplicações ${r.duplicacoes} (meta 0)`);
    for (const [n, v] of Object.entries(r.porNicho)) console.log(`  ${n}: ${v.acertos}/${v.casos}`);
    for (const f of r.falhas) console.log(`  falha ${f.id}: ${f.got.join(', ') || '(nenhum)'}`);
  }
  process.exit(passes(r) ? 0 : 1);
}
