// Eval "Visual First" das matérias recentes (sem IA, só banco e imagens):
// capa existe e é foto real (nunca arte genérica do R2), capa com 1200px ou mais, capa dupla/tripla quando o título
// cita 2-3 nomes, trailer do YouTube em matéria de trailer e blocos A2UI em matéria de mais de um assunto (nichos A2UI).
//   node scripts/evals/visual-eval.mjs   (DATABASE_URL; EVAL_HOURS padrão 72; EVAL_STATUS padrão published e draft)
import postgres from 'postgres';
import { imageSize } from '../image-size.mjs';
import { visualChecks } from './visual.mjs';
import { safeFetchUrl } from './safe-fetch.mjs';

if (!process.env.DATABASE_URL) throw new Error('falta DATABASE_URL');
const db = postgres(process.env.DATABASE_URL, { max: 2 });
const hours = Math.min(Math.max(Number(process.env.EVAL_HOURS) || 72, 1), 720);
const statuses = (process.env.EVAL_STATUS || 'published,draft,pending').split(',').map((s) => s.trim());
const a2uiNiches = (process.env.A2UI_NICHES ?? 'games').split(',').map((s) => s.trim()).filter(Boolean);
const rows = await db.unsafe(
  `select id, title, niche, excerpt, content, cover_url, status::text as status from posts
   where created_at > now() - make_interval(hours => $1) and status::text = any($2::text[]) order by created_at desc limit 60`,
  [hours, statuses],
);
await db.end();

const totals = {};
for (const post of rows) {
  let width = null;
  if (/^https:\/\//.test(post.cover_url || '')) {
    width = await imageSize(post.cover_url, safeFetchUrl).then((s) => s.width).catch(() => null);
  }
  const checks = visualChecks(post, { width, a2uiNiches });
  const fails = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
  for (const [k, ok] of Object.entries(checks)) {
    totals[k] ??= { ok: 0, total: 0 };
    totals[k].total++;
    if (ok) totals[k].ok++;
  }
  console.log(`${fails.length ? 'ERR' : 'OK '} [${post.status}] ${post.id} "${post.title}"${fails.length ? `: falhou ${fails.join(', ')}` : ''}`);
}
console.log(`\nMatérias: ${rows.length}`);
for (const [k, { ok, total }] of Object.entries(totals)) console.log(`  ${k}: ${ok}/${total} (${Math.round(ok / total * 100)}%)`);
// Capa genérica ou faltando é falha dura (nenhuma matéria pode ficar sem capa real).
if ((totals.capa_real && totals.capa_real.ok < totals.capa_real.total)) process.exitCode = 1;
