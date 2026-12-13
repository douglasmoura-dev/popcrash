// Eval de matéria completa do Generative Journalism (#97), com denominadores, resultado por nicho e
// comparação entre formatos (legado = só texto, atual = texto + blocos, generativo quando houver).
//   node scripts/evals/article-eval.mjs            -> fixtures rotuladas (articles.json), contra a linha de base versionada
//   node scripts/evals/article-eval.mjs banco      -> matérias reais (DATABASE_URL; EVAL_HOURS padrão 720)
//   node scripts/evals/article-eval.mjs canario    -> matérias reais divididas pelo balde do GJ_CANARY_PCT: decide
//                                                     promover / manter / reverter (ver scripts/gj-rollout.mjs)
// Linha de base: EVAL_BASELINE=arquivo.json (padrão nas fixtures: article-baseline.json); EVAL_SAVE_BASELINE=1 regrava.
// Sem GitHub Actions (custo): roda em `npm test` (fixtures) e no container do popcrash-news (banco/canário).
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { splitContent } from '../a2ui.mjs';
import { scoreArticle, aggregateArticles, checkTargets, articleRegressions, formats, DIMENSIONS } from './article-score.mjs';
import { bucket, canaryDecision, gjConfig } from '../gj-rollout.mjs';

const mode = process.argv[2] || 'fixtures';
const DEFAULT_BASELINE = fileURLToPath(new URL('./article-baseline.json', import.meta.url));

async function fromDb() {
  if (!process.env.DATABASE_URL) throw new Error('falta DATABASE_URL');
  const { default: postgres } = await import('postgres');
  const db = postgres(process.env.DATABASE_URL, { max: 1 });
  const hours = Math.min(Math.max(Number(process.env.EVAL_HOURS) || 720, 1), 8760);
  try {
    const rows = await db.unsafe(
      `select * from posts where created_at > now() - make_interval(hours => $1)
       and status::text in ('published', 'draft', 'pending') order by created_at desc limit 500`,
      [hours],
    );
    return rows.map((r) => {
      const { html, blocks } = splitContent(r.content || '');
      return { id: String(r.id), key: r.source_url || String(r.id), niche: r.niche, title: r.title, excerpt: r.excerpt, html, blocks, cover_alt: r.cover_alt ?? undefined };
    });
  } finally {
    await db.end();
  }
}

const fmt = (m) => (m && typeof m === 'object' ? `${m.ok}/${m.de}${m.pct != null ? ` (${m.pct}%)` : ''}` : String(m));
const KEYS = ['aprovadas', ...DIMENSIONS, 'adequacao_visual_elegiveis', 'validade', 'duplicacoes', 'fatos_inventados', 'diversidade_layouts'];
function show(name, r) {
  console.log(`\n${name}: ${r.materias} matéria(s), ${r.elegiveis} elegível(is)`);
  for (const k of KEYS) console.log(`  ${k.padEnd(27)} ${fmt(r[k])}`);
}

let failed = false;
const report = {};

if (mode === 'canario') {
  const cfg = gjConfig();
  const items = await fromDb();
  const canary = items.filter((i) => bucket(i.key) < cfg.canaryPct && (!cfg.niches.length || cfg.niches.includes(i.niche)));
  const control = items.filter((i) => !canary.includes(i));
  const c = aggregateArticles(canary.map(scoreArticle)).total;
  const l = aggregateArticles(control.map(scoreArticle)).total;
  show(`Canário (${cfg.canaryPct}%, modo ${cfg.mode})`, c);
  show('Controle', l);
  const d = canaryDecision(c, l, { minSample: Number(process.env.GJ_MIN_SAMPLE) || 20 });
  console.log(`\nDecisão: ${d.decisao}${d.motivos.length ? ` (${d.motivos.join('; ')})` : ''}`);
  Object.assign(report, { canario: c, controle: l, decisao: d });
  if (d.decisao === 'reverter') failed = true;
} else {
  let items = mode === 'banco' ? await fromDb() : JSON.parse(await readFile(new URL('./articles.json', import.meta.url), 'utf8'));
  if (mode !== 'banco') {
    console.log(`Fixtures rotuladas (não são matérias publicadas): ${items.length}`);
    const bad = items.filter((i) => i.ruim);
    const caught = bad.filter((i) => { const s = scoreArticle(i); return !s.ok && !s.dims[i.falha]; });
    console.log(`Casos ruins reprovados na dimensão esperada: ${caught.length}/${bad.length}`);
    for (const i of bad.filter((x) => !caught.includes(x))) console.log(`  escapou ${i.id} (esperado: ${i.falha})`);
    if (caught.length < bad.length) failed = true;
    items = items.filter((i) => !i.ruim);
  }
  // Mesmo conjunto em cada formato: o legado é a matéria sem blocos.
  const byFormat = {};
  for (const item of items) for (const [f, v] of Object.entries(formats(item))) (byFormat[f] ??= []).push(v);
  for (const [f, list] of Object.entries(byFormat)) report[f] = aggregateArticles(list.map(scoreArticle));

  const current = report.generativo ? 'generativo' : 'atual';
  show(`Formato ${current} — total`, report[current].total);
  for (const [n, r] of Object.entries(report[current].por_nicho)) show(`Formato ${current} — ${n}`, r);

  console.log('\nComparação com o legado (total):');
  for (const k of KEYS) {
    const row = Object.keys(report).map((f) => `${f} ${fmt(report[f].total[k])}`).join(' | ');
    console.log(`  ${k.padEnd(27)} ${row}`);
  }

  const targets = checkTargets(report[current].total);
  console.log(`\nMetas (#97): ${Object.entries(targets).map(([k, ok]) => `${k} ${ok ? 'OK' : 'NÃO'}`).join(' · ')}`);
  if (Object.values(targets).some((ok) => !ok)) failed = true;

  const basePath = process.env.EVAL_BASELINE || (mode === 'banco' ? '' : DEFAULT_BASELINE);
  if (basePath) {
    const base = await readFile(basePath, 'utf8').then(JSON.parse).catch(() => null);
    if (process.env.EVAL_SAVE_BASELINE === '1' || !base) {
      await writeFile(basePath, JSON.stringify(report[current].total, null, 1) + '\n');
      console.log(`Linha de base gravada em ${basePath}`);
    } else {
      const reg = articleRegressions(report[current].total, base);
      console.log(reg.length ? `Regressões: ${reg.join('; ')}` : 'Sem regressão contra a linha de base.');
      if (reg.length) failed = true;
    }
  }
}

if (process.env.EVAL_OUT) await writeFile(process.env.EVAL_OUT, JSON.stringify(report, null, 1));
if (failed) process.exitCode = 1;
