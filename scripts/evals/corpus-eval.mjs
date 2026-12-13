// Eval Visual First / A2UI (#54), com denominadores e resultado por nicho.
//   node scripts/evals/corpus-eval.mjs           -> corpus anotado (corpus.json): confere a detecção de necessidade visual
//                                                   contra a anotação e pontua as saídas de referência
//   node scripts/evals/corpus-eval.mjs banco     -> matérias reais do banco (DATABASE_URL; EVAL_HOURS padrão 720)
// Metas (#54): ≥95% de acerto em elegíveis, 100% de validade, zero fatos sem evidência e zero duplicações.
// Linha de base: EVAL_BASELINE=arquivo.json compara e falha em regressão; EVAL_SAVE_BASELINE=1 grava a atual.
// Sem GitHub Actions (custo): rodar no container do popcrash-news ou na máquina, antes de mergear mudança de A2UI.
import { readFile, writeFile } from 'node:fs/promises';
import { splitContent } from '../a2ui.mjs';
import { scoreItem, aggregate, checkTargets, regressions, detectNeeds } from './a2ui-score.mjs';

const mode = process.argv[2] || 'corpus';
let items;
if (mode === 'banco') {
  if (!process.env.DATABASE_URL) throw new Error('falta DATABASE_URL');
  const { default: postgres } = await import('postgres');
  const db = postgres(process.env.DATABASE_URL, { max: 1 });
  const hours = Math.min(Math.max(Number(process.env.EVAL_HOURS) || 720, 1), 8760);
  const rows = await db.unsafe(
    `select id, title, niche, excerpt, content, cover_url from posts
     where created_at > now() - make_interval(hours => $1) and status::text in ('published', 'draft', 'pending') order by created_at desc limit 500`,
    [hours],
  );
  await db.end();
  items = rows.map((r) => {
    const { html, blocks } = splitContent(r.content || '');
    return { id: String(r.id), niche: r.niche, title: r.title, excerpt: r.excerpt, html, blocks, cover_url: r.cover_url };
  });
} else {
  items = JSON.parse(await readFile(new URL('./corpus.json', import.meta.url), 'utf8'));
  // A detecção automática (usada nas matérias reais) precisa concordar com a anotação humana do corpus.
  const agree = items.filter((i) => JSON.stringify([...detectNeeds(i)].sort()) === JSON.stringify([...i.needs].sort()));
  console.log(`Detecção de necessidade visual x anotação: ${agree.length}/${items.length}`);
  for (const i of items.filter((x) => !agree.includes(x))) console.log(`  diverge ${i.id}: anotado ${i.needs.join(',') || '-'}, detectado ${detectNeeds(i).join(',') || '-'}`);
  // Casos marcados "ruim" são negativos: o eval tem que pegá-los.
  const bad = items.filter((i) => i.ruim);
  const caught = bad.filter((i) => { const s = scoreItem(i); return !s.correct || s.unsupported > 0 || s.duplicated || !s.valid; });
  console.log(`Casos ruins detectados: ${caught.length}/${bad.length}`);
  items = items.filter((i) => !i.ruim);
}

const scores = items.map(scoreItem);
const result = aggregate(scores);
const fmt = (m) => (m && typeof m === 'object' ? `${m.ok}/${m.de}${m.pct != null ? ` (${m.pct}%)` : ''}` : String(m));
const show = (name, r) => {
  console.log(`\n${name}: ${r.materias} matéria(s), ${r.elegiveis} elegível(is)`);
  for (const k of ['acerto_elegiveis', 'cobertura_elegiveis', 'visual_desnecessario', 'validade', 'duplicacao', 'fatos_sem_evidencia', 'capa_fallback']) {
    console.log(`  ${k.padEnd(22)} ${fmt(r[k])}`);
  }
};
show('Total', result.total);
for (const [n, r] of Object.entries(result.por_nicho)) show(n, r);

const targets = checkTargets(result.total);
console.log(`\nMetas (#54): ${Object.entries(targets).map(([k, ok]) => `${k} ${ok ? 'OK' : 'NÃO'}`).join(' · ')}`);
if (Object.values(targets).some((ok) => !ok)) process.exitCode = 1;

if (process.env.EVAL_BASELINE) {
  const base = await readFile(process.env.EVAL_BASELINE, 'utf8').then(JSON.parse).catch(() => null);
  if (process.env.EVAL_SAVE_BASELINE === '1' || !base) {
    await writeFile(process.env.EVAL_BASELINE, JSON.stringify(result.total, null, 1));
    console.log(`Linha de base gravada em ${process.env.EVAL_BASELINE}`);
  } else {
    const reg = regressions(result.total, base);
    console.log(reg.length ? `Regressões: ${reg.join('; ')}` : 'Sem regressão contra a linha de base.');
    if (reg.length) process.exitCode = 1;
  }
}
if (process.env.EVAL_OUT) await writeFile(process.env.EVAL_OUT, JSON.stringify(result, null, 1));
