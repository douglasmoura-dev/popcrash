// Eval do agente de aprovação.
//   node scripts/evals/approval-eval.mjs           -> casos fixos (approval-cases.json); precisa de NVIDIA_API_KEY
//   node scripts/evals/approval-eval.mjs historico  -> decisões reais do Douglas no banco (publicadas x reprovadas),
//        deixando cada matéria fora dos exemplos ao julgá-la. Precisa também de DATABASE_URL. EVAL_N (padrão 30).
// Saída: acerto, cobertura (quanto o agente decidiu em vez de deixar pendente), erros caso a caso.
// Regra de qualidade: nenhuma matéria reprovada pelo Douglas pode sair aprovada pelo agente (aprovação indevida = falha).
import { readFile } from 'node:fs/promises';
import postgres from 'postgres';
import { judgePost, decide, loadExamples } from '../approve-agent.mjs';
import { setup, ask } from './nvidia.mjs';

const mode = process.argv[2] || 'casos';
await setup();

let cases;
let db = null;
let examples = { approved: [], rejected: [] };
if (mode === 'historico') {
  if (!process.env.DATABASE_URL) throw new Error('falta DATABASE_URL');
  db = postgres(process.env.DATABASE_URL, { max: 2 });
  const n = Math.max(2, Number(process.env.EVAL_N || 30));
  const rows = await db.unsafe(
    `(select id, title, niche, excerpt, content, source_url, cover_url, 'aprovar' as esperado from posts where status::text = 'published' order by created_at desc limit $1)
     union all
     (select id, title, niche, excerpt, content, source_url, cover_url, 'reprovar' from posts where status::text in ('archived', 'rejected') order by created_at desc limit $1)`,
    [Math.ceil(n / 2)],
  );
  cases = rows.map((r) => ({ id: String(r.id), esperado: r.esperado, post: r }));
} else {
  cases = JSON.parse(await readFile(new URL('./approval-cases.json', import.meta.url), 'utf8'));
}

const results = [];
for (const c of cases) {
  try {
    if (db) examples = await loadExamples(db, { published: 'published', rejected: 'archived' }, c.id);
    const judge = await judgePost(examples, c.post, ask);
    const action = decide(judge, { genericCover: false });
    const got = action === 'approve' ? 'aprovar' : action === 'reject' ? 'reprovar' : 'pendente';
    results.push({ id: c.id, title: c.post.title, esperado: c.esperado, got, judge });
    console.log(`${got === c.esperado ? 'OK ' : got === 'pendente' ? '-- ' : 'ERR'} ${c.id}: esperado ${c.esperado}, agente ${got} (${judge.confianca}) ${judge.motivo}`);
  } catch (e) {
    console.error(`ERR ${c.id}: ${e.message}`);
    results.push({ id: c.id, esperado: c.esperado, got: 'erro' });
  }
}
if (db) await db.end();

const decided = results.filter((r) => r.got === 'aprovar' || r.got === 'reprovar');
const right = decided.filter((r) => r.got === r.esperado).length;
const badApprovals = results.filter((r) => r.esperado === 'reprovar' && r.got === 'aprovar');
console.log(`\nCasos: ${results.length} | decididos: ${decided.length} (${Math.round(decided.length / results.length * 100)}%) | ` +
  `acerto nos decididos: ${decided.length ? Math.round(right / decided.length * 100) : 0}% | aprovações indevidas: ${badApprovals.length}`);
if (badApprovals.length) process.exitCode = 1;
