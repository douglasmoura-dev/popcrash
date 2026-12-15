// Evals da inteligência visual (#150) no corpus único (corpus-100.json, compartilhado com as evals entre modelos).
//   node scripts/evals/visual-pipeline-eval.mjs corpus     -> escolhe as matérias do banco e grava o manifesto
//                                                             (EVAL_HOURS padrão 1440; imprime o JSON entre marcadores)
//   node scripts/evals/visual-pipeline-eval.mjs atual      -> linha de base: o que está gravado hoje (capa, direito,
//                                                             resolução, duplicata por hash, A2UI, visão opcional)
//   node scripts/evals/visual-pipeline-eval.mjs agente     -> mesmo corpus pelo Visual Research Agent (#145) em sombra:
//                                                             custo, cache, latência, falhas e abstenções medidos
//   node scripts/evals/visual-pipeline-eval.mjs comparar a.json b.json  -> diferença entre duas rodadas
// Env: DATABASE_URL; EVAL_OUT=arquivo.json; EVAL_BASELINE=arquivo.json (EVAL_SAVE_BASELINE=1 regrava);
//      EVAL_VISION=0 desliga o juiz de visão (NVIDIA_API_KEY); EVAL_HUMANO=respostas resumidas (cover-review.mjs);
//      EVAL_PAGINAS=saída do page-eval.mjs (SEO/CWV); EVAL_LIMIT limita o número de matérias; EVAL_IDS=1,2,3 só essas.
// Sem GitHub Actions (custo): roda no container do popcrash-news (tarefa do Coolify) ou na máquina.
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { readManifest, loadCorpus, selectCorpus, MANIFEST_PATH } from './corpus-shared.mjs';
import { scoreVisual, aggregateVisual, checkVisualTargets, compareVisual, visualRegressions, dhash, hamming } from './visual-pipeline-score.mjs';
import { safeFetchUrl } from './safe-fetch.mjs';

const mode = process.argv[2] || 'atual';
const MAX_BYTES = 12 * 1024 * 1024;
const fmt = (m) => (m == null ? 'não medido' : typeof m === 'object' && 'de' in m ? `${m.ok}/${m.de}${m.pct != null ? ` (${m.pct}%)` : ''}` : JSON.stringify(m));

const DUP_BITS = 6; // dHash (capas gravadas)
const DUP_PHASH = Number(process.env.VISUAL_DUP_DISTANCE || 10); // pHash do validador (ativos do agente)

async function download(url) {
  const res = await safeFetchUrl(url);
  if (!res.ok || !res.body) throw Object.assign(new Error(`imagem ${res.status}`), { http: res.status });
  const len = Number(res.headers.get('content-length') || 0);
  if (len > MAX_BYTES) throw new Error('imagem grande demais');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new Error('imagem grande demais');
  return buf;
}

// Roda fn sobre a lista com EVAL_CONCURRENCY tarefas ao mesmo tempo (padrão 4), mantendo a ordem do resultado.
const CONCURRENCY = Math.min(Math.max(Number(process.env.EVAL_CONCURRENCY) || 4, 1), 16);
async function pool(list, fn) {
  const out = new Array(list.length);
  let next = 0;
  const worker = async () => { while (next < list.length) { const i = next++; out[i] = await fn(list[i]); } };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, list.length) }, worker));
  return out;
}

async function inspect(url) {
  if (!/^https:\/\//.test(url || '')) return {};
  try {
    const buf = await download(url);
    const { width, height } = await sharp(buf).metadata();
    return { width, height, phash: await dhash(buf), abre: true };
  } catch (e) {
    // Resposta HTTP de erro = capa quebrada no site; erro de rede/DNS do ambiente = não medido.
    return { erro: String(e.message || e).slice(0, 120), abre: e.http ? false : null };
  }
}

async function db() {
  if (!process.env.DATABASE_URL) throw new Error('falta DATABASE_URL');
  const { default: postgres } = await import('postgres');
  return postgres(process.env.DATABASE_URL, { max: 2 });
}

async function buildManifest(sql) {
  const hours = Math.min(Math.max(Number(process.env.EVAL_HOURS) || 1440, 24), 8760);
  const rows = await sql.unsafe(
    `select id, niche, title, excerpt, content, source_url, status::text as status from posts
     where created_at > now() - make_interval(hours => $1) and status::text in ('published', 'draft', 'pending')
     order by created_at desc limit 2000`, [hours],
  );
  const manifest = { ...selectCorpus(rows, { target: Number(process.env.EVAL_TARGET) || 110 }), criado_em: new Date().toISOString(), janela_horas: hours };
  console.log(`Corpus: ${manifest.total} matérias ${JSON.stringify(manifest.por_nicho)}`);
  if (manifest.total < 100) console.log('ATENÇÃO: menos de 100 matérias elegíveis na janela; aumente EVAL_HOURS.');
  // O container do Coolify não versiona nada: o manifesto sai no log para ser gravado no repositório.
  console.log(`#CORPUS_JSON ${JSON.stringify(manifest)}`);
  return manifest;
}

async function corpusItems() {
  const sql = await db();
  let manifest = await readManifest(process.env.EVAL_MANIFEST || MANIFEST_PATH).catch(() => null);
  if (!manifest) {
    console.log('Manifesto do corpus ainda não versionado: montando agora (gravar o #CORPUS_JSON abaixo em scripts/evals/corpus-100.json).');
    manifest = await buildManifest(sql);
  }
  try {
    const { items, faltando } = await loadCorpus(sql, manifest);
    if (faltando.length) console.log(`Matérias do manifesto que não existem mais: ${faltando.join(', ')}`);
    const only = new Set(String(process.env.EVAL_IDS || '').split(',').map((x) => x.trim()).filter(Boolean));
    if (only.size) return items.filter((it) => only.has(String(it.id)));
    const limit = Number(process.env.EVAL_LIMIT) || items.length;
    // Com limite, intercala os nichos para a amostra continuar representativa.
    const pos = new Map();
    const order = items.map((it) => { const n = pos.get(it.niche) || 0; pos.set(it.niche, n + 1); return [n, it]; });
    return order.sort((a, b) => a[0] - b[0]).map(([, it]) => it).slice(0, limit);
  } finally {
    await sql.end();
  }
}

// Juiz de visão (NVIDIA grátis), opcional. Erro do modelo = null (não medido), nunca reprovação.
async function visionJudge() {
  if (process.env.EVAL_VISION === '0' || !process.env.NVIDIA_API_KEY) return null;
  const { setup } = await import('./nvidia.mjs');
  const { askVision, visionOn } = await import('../cover-check.mjs');
  const { titleSubject } = await import('../trailer.mjs');
  await setup();
  if (!visionOn()) return null;
  const { makeCoverJudge } = await import('../visual/cover-judge.mjs');
  // Mesmo juiz que o pipeline usa antes de gravar a capa (scripts/visual/cover-judge.mjs).
  const judge = makeCoverJudge({ ask: askVision, subjectOf: titleSubject });
  const { creditFromText, sourcePageFromUrl } = await import('./visual-pipeline-score.mjs');
  return async (item, url) => {
    // Banco sem cover_credit/cover_source_url: o crédito está no "Imagem: ..." do texto (o mesmo que o pipeline gravou e
    // que o juiz do pipeline usou para provar a identidade). Sem isso a régua perguntava à visão, que não reconhece rosto.
    const cover = { ...item, cover_url: url, cover_credit: item.cover_credit || creditFromText(item.html).credit,
      cover_source_url: item.cover_source_url || sourcePageFromUrl(url) };
    const { identidade, relevancia } = await judge(item, cover);
    return { identidade, relevancia };
  };
}

function markDuplicates(rows) {
  const dup = new Map();
  rows.forEach((a, i) => rows.slice(0, i).forEach((b) => {
    if (dup.has(a.id) || !a.url || !b.url) return;
    if (a.url === b.url || (a.phash && b.phash && hamming(a.phash, b.phash) <= DUP_BITS)) dup.set(a.id, b.id);
  }));
  return dup;
}

// Avaliação humana (cover-review.mjs resumir): nota estética e, como juiz de identidade, o defeito "entidade_errada".
const humano = process.env.EVAL_HUMANO ? JSON.parse(await readFile(process.env.EVAL_HUMANO, 'utf8')).porId : null;
const humanVision = (id) => (humano?.[id] ? { identidade: !humano[id].flags.includes('entidade_errada'), relevancia: null } : null);
const mergeVision = (machine, human) => (machine || human ? {
  identidade: human?.identidade === false ? false : machine?.identidade ?? human?.identidade ?? null,
  relevancia: machine?.relevancia ?? null,
} : null);

async function report(scores, label) {
  const result = aggregateVisual(scores, { humano });
  const show = (name, r) => {
    console.log(`\n${name}: ${r.materias} matéria(s)`);
    for (const k of ['adequacao_capa', 'adequacao_visual', 'abstencoes', 'falhas', 'cache_hit']) console.log(`  ${k.padEnd(30)} ${fmt(r[k])}${r[k]?.nao_medido ? ` · não medido ${r[k].nao_medido}` : ''}`);
    for (const k of ['imagens_incorretas', 'imagens_incorretas_publicadas', 'sem_direito', 'sem_direito_publicadas', 'fatos_sem_evidencia',
      'custo_medio_usd', 'chamadas_externas_media', 'visao_media', 'latencia_ms']) console.log(`  ${k.padEnd(30)} ${fmt(r[k])}`);
    for (const [k, c] of Object.entries(r.checks)) console.log(`  · ${k.padEnd(28)} ${fmt(c)}${c.nao_medido ? ` · não medido ${c.nao_medido}` : ''}`);
    if (Object.keys(r.motivos_sem_direito).length) console.log(`  motivos sem direito: ${JSON.stringify(r.motivos_sem_direito)}`);
    console.log(`  fontes: ${JSON.stringify(r.fontes)}`);
    if (r.estetica_humana) console.log(`  estética (humana): média ${r.estetica_humana.media}, boas ${fmt(r.estetica_humana.boas)}`);
  };
  show(`${label} — total`, result.total);
  for (const [n, r] of Object.entries(result.por_nicho)) show(n, r);
  // Casos em que o sistema não achou imagem adequada: listados à parte (pedido do Douglas).
  const abst = scores.filter((s) => s.abstencao);
  if (abst.length) console.log(`\nSem imagem adequada (${abst.length}): ${abst.map((s) => `${s.id} [${s.niche}, ${s.source}]`).join('; ')}`);
  // Capas reprovadas, prontas para REFAZER_IDS (troca pelo agente).
  const refazer = scores.filter((s) => s.adequada_capa === false).map((s) => s.id);
  if (refazer.length) console.log(`\nCapas reprovadas (${refazer.length}): REFAZER_IDS=${refazer.join(',')}`);
  const targets = checkVisualTargets(result.total);
  console.log(`\nMetas (#150): ${Object.entries(targets).map(([k, v]) => `${k} ${v === true ? 'OK' : v === false ? 'NÃO' : 'NÃO MEDIDO'}`).join(' · ')}`);
  if (process.env.EVAL_PAGINAS) {
    result.paginas = JSON.parse(await readFile(process.env.EVAL_PAGINAS, 'utf8')).totals;
    console.log(`SEO/CWV (page-eval): ${Object.entries(result.paginas).map(([k, v]) => `${k} ${v.ok}/${v.total}`).join(' · ')}`);
  }
  if (process.env.EVAL_BASELINE) {
    const base = await readFile(process.env.EVAL_BASELINE, 'utf8').then(JSON.parse).catch(() => null);
    if (process.env.EVAL_SAVE_BASELINE === '1' || !base) {
      await writeFile(process.env.EVAL_BASELINE, JSON.stringify(result.total, null, 1));
      console.log(`Linha de base gravada em ${process.env.EVAL_BASELINE}`);
    } else {
      const reg = visualRegressions(result.total, base);
      console.log(reg.length ? `Regressões: ${reg.join('; ')}` : 'Sem regressão contra a linha de base.');
      if (reg.length) process.exitCode = 1;
    }
  }
  const out = { modo: label, em: new Date().toISOString(), ...result, metas: targets, itens: scores };
  if (process.env.EVAL_OUT) await writeFile(process.env.EVAL_OUT, JSON.stringify(out, null, 1));
  // Linha única para a tarefa do Coolify (o log é o único jeito de tirar o resultado do container).
  console.log(`\n#EVAL_JSON ${JSON.stringify({ modo: label, total: result.total, metas: targets, itens: scores.map((s) => ({ id: s.id, niche: s.niche, title: s.title, url: s.url, source: s.source, falhas_capa: s.falhas_capa })) })}`);
  return out;
}

if (mode === 'corpus') {
  const sql = await db();
  const manifest = await buildManifest(sql).finally(() => sql.end());
  await writeFile(process.env.EVAL_MANIFEST || MANIFEST_PATH, JSON.stringify(manifest, null, 1));
} else if (mode === 'atual') {
  const items = await corpusItems();
  const judge = await visionJudge();
  const rows = await pool(items, async (it) => ({ it, id: it.id, url: it.cover_url, ...(await inspect(it.cover_url)) }));
  const dup = markDuplicates(rows);
  // Juiz de visão em paralelo (2 perguntas por capa): em série, 110 capas passavam de 30 min e a tarefa morria sem log.
  const first = await pool(rows, (r) => (judge && r.url && !r.erro ? judge(r.it, r.url) : null));
  // Notas que voltaram null (429 com 4 em paralelo): segunda passada em série, para não ficarem "não medido".
  const { fillMissing } = await import('../visual/cover-judge.mjs');
  const pendentes = first.filter((v) => v && (v.identidade === null || v.relevancia === null)).length;
  if (pendentes) console.log(`Juiz: ${pendentes} nota(s) sem resposta; segunda passada em série`);
  const visions = judge ? await fillMissing(first, (i) => judge(rows[i].it, rows[i].url)) : first;
  const scores = [];
  for (const [i, r] of rows.entries()) {
    const vision = mergeVision(visions[i], humanVision(r.id));
    const s = scoreVisual(r.it, { opens: r.abre, width: r.width, height: r.height, dupOf: dup.get(r.id), vision });
    scores.push({ ...s, title: r.it.title, url: r.url, width: r.width ?? null, height: r.height ?? null, phash: r.phash ?? null, erro_download: r.erro ?? null });
    const fails = Object.entries(s.checks).filter(([, v]) => v === false).map(([k]) => k);
    console.log(`capa ${s.adequada_capa === true ? 'OK ' : s.adequada_capa === false ? 'ERR' : '-- '} · ${s.adequada === true ? 'OK ' : s.adequada === false ? 'ERR' : '-- '} ${r.id} [${r.it.niche}/${s.source}] "${r.it.title}"${fails.length ? `: ${fails.join(', ')}` : ''}`);
  }
  await report(scores, 'atual');
} else if (mode === 'agente') {
  // O agente (#145) precisa exportar research() e defaultDeps({ db }) -> { adapters, validate, planner?, ledger? }.
  let mod;
  try { mod = await import('../visual/research.mjs'); } catch { console.log('Visual Research Agent (#145) ainda não existe neste código: nada a medir.'); process.exit(0); }
  const { visualRequest } = await import('../visual/contracts.mjs');
  const { titleSubject } = await import('../trailer.mjs');
  const items = await corpusItems();
  const judge = await visionJudge();
  const sql = await db();
  const KIND = { games: 'game', filmes: 'film', animes: 'anime', cultura_pop: 'concept', tech_ai: 'product' };
  const deps = { db: sql, ...(mod.defaultDeps ? await mod.defaultDeps({ db: sql }) : {}) };
  const scores = [];
  const seen = [];
  try {
    for (const it of items) {
      const t0 = Date.now();
      let res = null, failed = false;
      try {
        const req = visualRequest({ entity: { name: titleSubject(it.title) || it.title, kind: KIND[it.niche] || 'concept' },
          context: { title: it.title, niche: it.niche, postId: Number(it.id) }, purpose: 'cover', count: 1 });
        res = await mod.research(req, deps);
      } catch (e) { failed = true; console.log(`falha ${it.id}: ${String(e.message || e).slice(0, 160)}`); }
      const ms = Date.now() - t0;
      const a = res?.assets?.[0];
      const view = { ...it, cover_url: a?.url || '', cover_credit: a?.credit || '', cover_license: a?.license || '', cover_source_url: a?.sourcePage || '' };
      const dupOf = a?.phash ? seen.find((x) => hamming(x.phash, a.phash) <= DUP_PHASH)?.id : undefined;
      if (a?.phash) seen.push({ id: it.id, phash: a.phash });
      const vision = mergeVision(judge && a?.url ? await judge(it, a.url) : null, humanVision(it.id));
      const s = scoreVisual(view, { width: a?.width, height: a?.height, dupOf, vision, source: a?.source, rights: a?.rights,
        abstained: !a || res?.abstained, failed, cost: res?.cost, ms });
      scores.push({ ...s, title: it.title, url: a?.url || '', motivo_abstencao: res?.reason || null });
      console.log(`${s.adequada === true ? 'OK ' : s.adequada === false ? 'ERR' : '-- '} ${it.id} [${it.niche}/${s.source}] ${ms}ms "${it.title}"${res?.abstained ? ` (absteve: ${res.reason || '?'})` : ''}`);
    }
  } finally {
    await sql.end();
  }
  await report(scores, 'agente');
} else if (mode === 'comparar') {
  const [a, b] = await Promise.all(process.argv.slice(3, 5).map((f) => readFile(f, 'utf8').then(JSON.parse)));
  if (!a || !b) throw new Error('uso: comparar antes.json depois.json');
  const diff = compareVisual(a.total, b.total);
  console.log(`${a.modo} (${a.em}) x ${b.modo} (${b.em})`);
  for (const [k, v] of Object.entries(diff)) console.log(`  ${k.padEnd(34)} ${v.antes ?? '-'} -> ${v.depois ?? '-'}${v.delta != null ? ` (${v.delta > 0 ? '+' : ''}${v.delta})` : ''}`);
  if (process.env.EVAL_OUT) await writeFile(process.env.EVAL_OUT, JSON.stringify(diff, null, 1));
} else {
  throw new Error(`modo desconhecido: ${mode}`);
}
