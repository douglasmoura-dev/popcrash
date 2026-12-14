// Evals comparativos entre modelos (diretriz Free First, #97/#153): o mesmo corpus (corpus-100.json, #150),
// o mesmo prompt e o mesmo motor; só o modelo muda. Roda no container do popcrash-news (tem rede e chaves).
//   node scripts/evals/model-eval.mjs                 todos os modelos da cadeia com chave, prompt completo e dinâmico
//   EVAL_MODELS='[{"provider":"nvidia","model":"...","tier":"free"}]'   modelos específicos
//   EVAL_PROMPT=completo|dinamico|completo,dinamico   EVAL_LIMIT=20 (matérias)   EVAL_MOTOR=1 inclui "só motor" (sem IA)
//   EVAL_OFFSET=40 EVAL_LIMIT=20 roda um lote; EVAL_MODEL=nvidia:nvidia/modelo escolhe um modelo sem JSON no comando
//   Lotes: cada um imprime #MODEL_EVAL_ROWS; scripts/evals/model-eval-merge.mjs junta os logs no resumo final.
// Saída: tabela no log e a linha #MODEL_EVAL_JSON {...} com o relatório inteiro (para versionar a evidência).
// Custo: modelos pagos só entram se a chave existir; premium só com LLM_PREMIUM=1. Gemini fora (decisão do Douglas).
import { chat, chainFromEnv, newRun, parseJsonObject, resetHealth } from '../llm.mjs';
import { blocosGuide, redacaoSystem } from '../prompts.mjs';
import { planSurface } from '../engine.mjs';
import { readManifest, loadCorpus, withSourceText } from './corpus-shared.mjs';
import { safeFetchUrl } from './safe-fetch.mjs';
import { scoreRun, summarize, missedTargets } from './model-score.mjs';

const plain = (v, max) => (typeof v === 'string' ? v.replace(/<[^>]+>/g, ' ').slice(0, max) : '');
const noTags = (s = '', max = 6000) => String(s).replace(/[<>]/g, ' ').slice(0, max);

function parseOut(raw) {
  const o = parseJsonObject(raw);
  if (typeof o?.title !== 'string' || typeof o?.content !== 'string' || !o.content.trim()) throw new Error('sem title/content');
  return { title: plain(o.title, 200), excerpt: plain(o.excerpt, 300), content: o.content.slice(0, 20000), blocos: Array.isArray(o.blocos) ? o.blocos : [], categoria: o.categoria };
}

async function generate(item, model, mode) {
  const run = newRun();
  const text = `${item.title} ${item.source_text}`;
  try {
    const { value } = await chat({
      task: 'eval', version: `eval-${mode}`, run, json: true, maxTokens: 6000, temperature: 0.5, timeoutMs: 180_000, cache: false, // sem cache: a chave não separa modelos e um modelo herdaria a resposta do outro
      validate: parseOut,
      messages: [
        { role: 'system', content: redacaoSystem(false) + blocosGuide({ niche: item.niche, text, mode }) },
        { role: 'user', content: `Nicho: ${item.niche}\n<noticia>\nTítulo: ${noTags(item.title, 300)}\n\n${noTags(item.source_text)}\n</noticia>` },
      ],
    }, { chain: [model] });
    return { out: value, call: run.summary() };
  } catch (e) {
    const sum = run.summary();
    return { out: null, call: { ...sum, error: [e.message, ...sum.errors].join('; ').slice(0, 300) } };
  }
}

const limit = Math.max(1, Math.min(Number(process.env.EVAL_LIMIT) || 200, 500));
const modes = (process.env.EVAL_PROMPT || 'completo,dinamico').split(',').map((s) => s.trim()).filter((m) => ['completo', 'dinamico'].includes(m));
const offset = Math.max(0, Number(process.env.EVAL_OFFSET) || 0);
// EVAL_MODEL=nvidia:nvidia/modelo (um modelo, sem JSON no comando) ou EVAL_MODELS='[{...}]'.
const oneModel = process.env.EVAL_MODEL?.match(/^(\w+):(.+)$/);
const models = oneModel ? [{ provider: oneModel[1], model: oneModel[2], tier: process.env.EVAL_TIER || 'free', in: 0, out: 0 }]
  : process.env.EVAL_MODELS ? JSON.parse(process.env.EVAL_MODELS) : chainFromEnv().filter((m) => m.provider !== 'gemini');
// Linhas de cada lote no log: npm run eval:modelos:juntar junta os lotes (sobrevive a redeploy no meio da rodada).
const emitRows = (modelo, tier, prompt, linhas) => console.log(`#MODEL_EVAL_ROWS ${JSON.stringify({ modelo, tier, prompt, offset, linhas })}`);

if (!process.env.DATABASE_URL) throw new Error('falta DATABASE_URL');
const { default: postgres } = await import('postgres');
const db = postgres(process.env.DATABASE_URL, { max: 1 });
const { items: all, faltando } = await loadCorpus(db, await readManifest());
await db.end();
const items = (await withSourceText(all.slice(offset, offset + limit), { fetcher: safeFetchUrl })).filter((i) => (i.source_text || '').length >= 300);
console.log(`corpus: ${items.length} matérias com fonte (${faltando.length} apagadas, ${Math.max(0, Math.min(all.length - offset, limit)) - items.length} sem fonte legível); modelos: ${models.map((m) => m.model).join(', ')}; prompts: ${modes.join(', ')}`);

const report = { gerado: new Date().toISOString(), corpus: items.length, resultados: [] };
// Linha de base sem IA: só o fallback determinístico do motor sobre o texto já publicado.
if (process.env.EVAL_MOTOR === '1') {
  const rows = items.map((item) => scoreRun({ item, out: { title: item.title, excerpt: item.excerpt, content: item.html, blocos: [] },
    plan: planSurface([], item.source_text, item.niche, item.html), call: {} }));
  emitRows('so-motor', 'codigo', '-', rows);
  report.resultados.push({ modelo: 'so-motor', tier: 'codigo', prompt: '-', resumo: summarize(rows), metas_falhas: missedTargets(summarize(rows)) });
}
for (const model of models) {
  for (const mode of modes) {
    resetHealth();
    const rows = [];
    for (const item of items) {
      const { out, call } = await generate(item, model, mode);
      const plan = out ? planSurface(out.blocos, `${item.title} ${item.source_text}`, item.niche, out.content) : null;
      rows.push(scoreRun({ item, out, plan, call: { ...call, ms: call.ms } }));
    }
    const resumo = summarize(rows);
    emitRows(`${model.provider}:${model.model}`, model.tier, mode, rows);
    report.resultados.push({ modelo: `${model.provider}:${model.model}`, tier: model.tier, prompt: mode, resumo, metas_falhas: missedTargets(resumo), linhas: rows });
    console.log(`${model.model} [${mode}] ${JSON.stringify(resumo)}`);
    // Motivo das falhas (sem isso, 100% de falha não diz se foi chave, timeout, 404 ou JSON inválido).
    const erros = [...new Set(rows.filter((r) => r.falhou).map((r) => r.erro))].slice(0, 5);
    if (erros.length) console.log(`  erros: ${erros.join(' | ')}`);
  }
}
console.table(report.resultados.map((r) => ({
  modelo: r.modelo, nivel: r.tier, prompt: r.prompt, falhas: r.resumo.falhas.pct, aprovadas: r.resumo.aprovadas,
  adequacao: r.resumo.adequacao_visual_elegiveis.pct, validade: r.resumo.validade, inventados: r.resumo.fatos_inventados,
  duplic: r.resumo.duplicacoes, fallback: r.resumo.uso_fallback, copia: r.resumo.copia_da_fonte,
  tokens: r.resumo.tokens_por_materia, usd: r.resumo.usd_por_materia, seg: r.resumo.latencia_media_s,
})));
console.log(`#MODEL_EVAL_JSON ${JSON.stringify({ ...report, resultados: report.resultados.map(({ linhas, ...r }) => r) })}`);
