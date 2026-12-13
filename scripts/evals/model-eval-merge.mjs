// Junta os lotes do eval:modelos (linhas #MODEL_EVAL_ROWS dos logs) num resumo por modelo e prompt.
//   node scripts/evals/model-eval-merge.mjs lote1.log lote2.log ...   (sem arquivos: lê da entrada padrão)
// A mesma matéria repetida (lote rodado de novo) conta uma vez: vale a última linha.
import { readFile } from 'node:fs/promises';
import { summarize, missedTargets } from './model-score.mjs';

/** Agrupa as linhas por modelo + prompt, sem repetir matéria. */
export function mergeBatches(text) {
  const groups = new Map();
  for (const line of String(text).split('\n')) {
    const at = line.indexOf('#MODEL_EVAL_ROWS ');
    if (at < 0) continue;
    let batch;
    try { batch = JSON.parse(line.slice(at + 17)); } catch { continue; }
    if (!batch?.modelo || !Array.isArray(batch.linhas)) continue;
    const key = `${batch.modelo}|${batch.prompt}`;
    if (!groups.has(key)) groups.set(key, { modelo: batch.modelo, tier: batch.tier, prompt: batch.prompt, byId: new Map() });
    for (const row of batch.linhas) groups.get(key).byId.set(row.id, row);
  }
  return [...groups.values()].map(({ byId, ...g }) => {
    const resumo = summarize([...byId.values()]);
    return { ...g, resumo, metas_falhas: missedTargets(resumo) };
  });
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop());
if (isMain) {
  const files = process.argv.slice(2);
  const read = async () => { let s = ''; for await (const c of process.stdin) s += c; return s; };
  const text = files.length ? (await Promise.all(files.map((f) => readFile(f, 'utf8')))).join('\n') : await read();
  const resultados = mergeBatches(text);
  console.table(resultados.map((r) => ({
    modelo: r.modelo, prompt: r.prompt, materias: r.resumo.materias, falhas: r.resumo.falhas.pct, aprovadas: r.resumo.aprovadas,
    adequacao: r.resumo.adequacao_visual_elegiveis.pct, validade: r.resumo.validade, inventados: r.resumo.fatos_inventados,
    duplic: r.resumo.duplicacoes, fallback: r.resumo.uso_fallback, tokens: r.resumo.tokens_por_materia, seg: r.resumo.latencia_media_s,
  })));
  console.log(`#MODEL_EVAL_JSON ${JSON.stringify({ gerado: new Date().toISOString(), resultados })}`);
}
