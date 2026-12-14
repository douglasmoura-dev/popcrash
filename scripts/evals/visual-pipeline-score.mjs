// Pontuação da inteligência visual (#150), sem rede nem banco. Mesma régua para a implementação atual (o que está gravado no
// banco) e para o agente novo (#145-#149), para comparar as duas no mesmo corpus.
// Cada checagem é true/false/null; null = não medido (ex.: sem juiz de visão) e não entra no denominador.
import { rightsFor, canPublish, MIN_WIDTH } from '../visual/contracts.mjs';
import { scoreItem } from './a2ui-score.mjs';
import { goodRatio, MULTI_PATHS } from './visual.mjs';

// Fonte (chave de SOURCES do contrato) a partir do endereço da capa gravada.
const HOSTS = [
  [/(^|\.)steamstatic\.com$|(^|\.)steampowered\.com$/, 'steam'],
  [/(^|\.)image\.tmdb\.org$/, 'tmdb'],
  [/(^|\.)anilist\.co$/, 'anilist'],
  [/(^|\.)playstation\.(com|net)$/, 'playstation'],
  [/(^|\.)nintendo(-europe)?\.(com|net)$|(^|\.)nintendo\.co\.jp$/, 'nintendo'],
  [/(^|\.)xbox\.com$|(^|\.)microsoft\.com$|(^|\.)s-microsoft\.com$/, 'xbox'],
  [/(^|\.)ytimg\.com$|(^|\.)youtube\.com$/, 'youtube'],
  [/^(upload|thumb)\.wikimedia\.org$/, 'commons'],
  [/(^|\.)openverse\.org$|(^|\.)staticflickr\.com$/, 'openverse'],
  [/(^|\.)pexels\.com$/, 'pexels'],
  [/(^|\.)unsplash\.com$/, 'unsplash'],
];
const OWN_HOST = /(^|\.)popcrash\.com\.br$/;
export function sourceOf(url = '') {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (MULTI_PATHS.test(url)) return 'composed';
  if (/\/fallback\//.test(u.pathname)) return 'r2_fallback';
  if (/\/(ia|ai)[-/]/.test(u.pathname)) return 'ai';
  // Arte do PopCrash no R2: capas/ = motor de capas (#149), admin/ = recorte/montagem do /admin com crédito obrigatório.
  // As duas são montagem própria com fotos validadas; ai_concept é ilustração gerada.
  if (OWN_HOST.test(u.hostname) && /^\/capas\/[^/]*-ai_concept-/.test(u.pathname)) return 'ai';
  if (OWN_HOST.test(u.hostname) && /^\/(capas|admin)\//.test(u.pathname)) return 'composed';
  return HOSTS.find(([re]) => re.test(u.hostname))?.[1] || null;
}

// dHash/Hamming do validador (#146): mesmo hash nas evals e no pipeline.
export { dhash, hamming } from '../visual/validate.mjs';

const CREDIT_IN_TEXT = /<em>\s*Imagem:\s*([^<]+)<\/em>/i;
// Banco sem as colunas cover_*: o fill-news grava "Imagem: crédito, licença" no fim do texto.
const LICENSE_TAIL = /^(cc0|pdm?\b|public domain|dom[ií]nio p[uú]blico|(cc[- ]?)?by(-sa|-nc|-nd)*[- ]?\d|licen[çc]a |material de divulga)/i;
export function creditFromText(html = '') {
  const raw = String(html).match(CREDIT_IN_TEXT)?.[1]?.replace(/&amp;/g, '&').trim() || '';
  const i = raw.lastIndexOf(', ');
  const tail = i > 0 ? raw.slice(i + 2).trim() : '';
  return LICENSE_TAIL.test(tail) ? { credit: raw.slice(0, i).trim(), license: tail } : { credit: raw, license: '' };
}

// Página de origem que o endereço da imagem determina sem ambiguidade (arquivo do Commons, foto do Flickr, app da
// Steam). Só serve quando a coluna cover_source_url não existe ou veio vazia.
export function sourcePageFromUrl(url = '') {
  let u;
  try { u = new URL(url); } catch { return ''; }
  if (/^(upload|thumb)\.wikimedia\.org$/.test(u.hostname)) {
    const parts = u.pathname.split('/');
    const at = parts.indexOf('thumb');
    const file = at > 0 ? parts[at + 3] : parts.at(-1);
    return /\.\w{3,4}$/.test(file || '') ? `https://commons.wikimedia.org/wiki/File:${file}` : '';
  }
  const flickr = u.hostname.endsWith('staticflickr.com') && u.pathname.match(/\/(\d{5,})_[0-9a-f]+/);
  if (flickr) return `https://www.flickr.com/photo.php?id=${flickr[1]}`;
  const steam = /steamstatic\.com$/.test(u.hostname) && u.pathname.match(/\/apps\/(\d+)\//);
  if (steam) return `https://store.steampowered.com/app/${steam[1]}/`;
  return '';
}

const CAPA = ['capa', 'capa_real', 'capa_abre', 'direito', 'credito', 'resolucao', 'proporcao', 'sem_duplicata', 'identidade', 'relevancia'];

// Identidade comprovada pelos metadados da fonte: o nome do assunto aparece no crédito, na página de origem ou no
// endereço da imagem (mesma regra de 2 provas do agente; a visão não reconhece rosto).
const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function identityByMetadata(subject, item = {}) {
  const name = norm(subject);
  if (name.length < 4 || !name.includes(' ') && name.length < 6) return false;
  let page = item.cover_source_url || '';
  try { page = decodeURIComponent(page); } catch { /* mantém */ }
  let file = item.cover_url || '';
  try { file = decodeURIComponent(new URL(file).pathname); } catch { file = ''; }
  return [item.cover_credit, page, file].some((t) => ` ${norm(t)} `.includes(` ${name} `));
}

/**
 * Pontua a parte visual de uma matéria.
 * item: { niche, title, html, blocks, needs, status, cover_url, cover_credit, cover_license, cover_source_url }
 * ctx:  { opens, width, height, dupOf, vision: { identidade, relevancia } | null, source?, rights?, failed?, abstained? }
 */
export function scoreVisual(item, ctx = {}) {
  const url = item.cover_url || '';
  const source = ctx.source ?? sourceOf(url);
  const inText = creditFromText(item.html);
  const credit = item.cover_credit || inText.credit;
  const license = item.cover_license || inText.license;
  const rights = ctx.rights ?? (source ? rightsFor(source, license) : 'unknown');
  // Montagem é arte própria feita com fotos de outras fontes: só passa com o crédito das fotos.
  const sourcePage = item.cover_source_url || sourcePageFromUrl(url);
  const publishable = source === 'composed' ? Boolean(credit) : canPublish({ rights, credit, sourcePage });
  const motivoDireito = publishable || !url ? null
    : !source ? 'fonte_desconhecida' : rights === 'unknown' ? 'licenca_desconhecida' : !credit ? 'sem_credito' : !sourcePage ? 'sem_pagina_origem' : rights;
  const a2 = scoreItem({ ...item, blocks: item.blocks || [] });
  const hasBlocks = (item.blocks || []).length > 0;
  const real = Boolean(url) && !['r2_fallback', 'ai'].includes(source);
  const checks = {
    capa: Boolean(url),
    capa_real: url ? real : false,
    capa_abre: url ? (ctx.opens ?? null) : null,
    direito: url ? publishable : null,
    credito: url && source !== 'r2_fallback' ? Boolean(credit) : null,
    resolucao: ctx.width ? ctx.width >= MIN_WIDTH.cover : null,
    proporcao: ctx.width && ctx.height ? goodRatio(ctx.width, ctx.height) : null,
    sem_duplicata: url ? !ctx.dupOf : null,
    identidade: ctx.vision?.identidade ?? null,
    relevancia: ctx.vision?.relevancia ?? null,
    cobertura_visual: a2.eligible ? a2.correct : null,
    composicao_a2ui: hasBlocks ? a2.valid && !a2.duplicated && a2.unsupported === 0 : null,
    sem_visual_desnecessario: a2.eligible ? null : !a2.unnecessary,
  };
  // Adequada: nenhuma checagem reprovou E as essenciais foram medidas (abre, resolução, direito, duplicata e um juiz
  // de identidade/relevância, por visão ou humano). Essencial sem medição = null (não medido), fora do denominador:
  // nunca declarar adequação sem evidência.
  const ADEQ = ['capa', 'capa_real', 'capa_abre', 'direito', 'credito', 'resolucao', 'proporcao', 'sem_duplicata', 'identidade', 'relevancia', 'cobertura_visual', 'composicao_a2ui', 'sem_visual_desnecessario'];
  const ESSENCIAIS = ['capa_abre', 'direito', 'resolucao', 'sem_duplicata'];
  const reprovou = ADEQ.some((k) => checks[k] === false);
  const medido = ESSENCIAIS.every((k) => checks[k] !== null) && (checks.identidade !== null || checks.relevancia !== null);
  const adequada = reprovou ? false : medido ? true : null;
  // Capa adequada: só as checagens da capa (sem os blocos A2UI do corpo). Meta do Douglas (14/12): 99%.
  const falhasCapa = CAPA.filter((k) => checks[k] === false);
  const adequadaCapa = falhasCapa.length ? false : medido ? true : null;
  return {
    id: item.id,
    niche: item.niche || '?',
    publicada: item.status === 'published',
    source: source || 'desconhecida',
    rights,
    motivo_direito: motivoDireito,
    checks,
    adequada,
    adequada_capa: adequadaCapa,
    falhas_capa: falhasCapa,
    // Imagem errada: juiz (visão ou humano) disse que não é a entidade ou não tem a ver com a matéria.
    incorreta: checks.identidade === false || checks.relevancia === false,
    sem_direito: checks.direito === false,
    // O sistema não achou imagem adequada (sem capa, arte genérica ou agente abstendo-se): reportado à parte.
    abstencao: Boolean(ctx.abstained) || !real,
    falha: Boolean(ctx.failed),
    cost: ctx.cost || null,
    ms: Number.isFinite(ctx.ms) ? ctx.ms : null,
    unsupported: a2.unsupported,
  };
}

const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const rate = (rows, pred) => ({ ok: rows.filter(pred).length, de: rows.length, pct: pct(rows.filter(pred).length, rows.length) });
const quant = (xs, q) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };

/** Totais (e por nicho). humano: { [id]: { nota: 1-5, flags: [] } } da avaliação humana das capas. */
export function aggregateVisual(scores, { humano = null } = {}) {
  const calc = (rows) => {
    const checks = {};
    for (const r of rows) {
      for (const [k, v] of Object.entries(r.checks)) {
        checks[k] ??= { ok: 0, de: 0, nao_medido: 0 };
        if (v === null) checks[k].nao_medido++; else { checks[k].de++; if (v) checks[k].ok++; }
      }
    }
    for (const c of Object.values(checks)) c.pct = pct(c.ok, c.de);
    const pub = rows.filter((r) => r.publicada);
    const costs = rows.map((r) => r.cost).filter(Boolean);
    const hits = costs.reduce((s, c) => s + (c.cacheHits || 0), 0);
    const misses = costs.reduce((s, c) => s + (c.cacheMisses || 0), 0);
    const ms = rows.map((r) => r.ms).filter(Number.isFinite);
    const notas = humano ? rows.map((r) => humano[r.id]?.nota).filter(Number.isFinite) : [];
    return {
      materias: rows.length,
      adequacao_visual: { ...rate(rows.filter((r) => r.adequada !== null), (r) => r.adequada), nao_medido: rows.filter((r) => r.adequada === null).length },
      adequacao_capa: { ...rate(rows.filter((r) => r.adequada_capa != null), (r) => r.adequada_capa), nao_medido: rows.filter((r) => r.adequada_capa == null).length },
      imagens_incorretas: rows.filter((r) => r.incorreta).length,
      imagens_incorretas_publicadas: pub.filter((r) => r.incorreta).length,
      sem_direito: rows.filter((r) => r.sem_direito).length,
      sem_direito_publicadas: pub.filter((r) => r.sem_direito).length,
      abstencoes: rate(rows, (r) => r.abstencao),
      falhas: rate(rows, (r) => r.falha),
      fatos_sem_evidencia: rows.reduce((s, r) => s + r.unsupported, 0),
      // Custo e cache só existem quando o pipeline registra (agente novo); o atual não registra: null = não medido.
      cache_hit: hits + misses ? { ok: hits, de: hits + misses, pct: pct(hits, hits + misses) } : null,
      custo_medio_usd: costs.length ? Math.round(costs.reduce((s, c) => s + (c.usd || 0), 0) / costs.length * 1e6) / 1e6 : null,
      chamadas_externas_media: costs.length ? Math.round(costs.reduce((s, c) => s + (c.externalCalls || 0), 0) / costs.length * 10) / 10 : null,
      visao_media: costs.length ? Math.round(costs.reduce((s, c) => s + (c.visionCalls || 0), 0) / costs.length * 10) / 10 : null,
      latencia_ms: ms.length ? { p50: quant(ms, 0.5), p95: quant(ms, 0.95) } : null,
      motivos_sem_direito: rows.filter((r) => r.motivo_direito).reduce((m, r) => ({ ...m, [r.motivo_direito]: (m[r.motivo_direito] || 0) + 1 }), {}),
      fontes: Object.fromEntries([...new Set(rows.map((r) => r.source))].map((s) => [s, rows.filter((r) => r.source === s).length])),
      estetica_humana: notas.length ? {
        avaliadas: notas.length,
        media: Math.round(notas.reduce((a, b) => a + b, 0) / notas.length * 100) / 100,
        boas: rate(notas.map((n) => ({ n })), (x) => x.n >= 4),
        flags: rows.flatMap((r) => humano[r.id]?.flags || []).reduce((m, f) => ({ ...m, [f]: (m[f] || 0) + 1 }), {}),
      } : null,
      checks,
    };
  };
  const niches = [...new Set(scores.map((s) => s.niche))].sort();
  return { total: calc(scores), por_nicho: Object.fromEntries(niches.map((n) => [n, calc(scores.filter((s) => s.niche === n))])) };
}

// Metas da #150. Meta sem medição (ex.: sem juiz de identidade) NÃO conta como atingida.
export const TARGETS = { adequacao_capa: 99, adequacao_visual: 95, imagens_incorretas_publicadas: 0, sem_direito_publicadas: 0 };
export function checkVisualTargets(total) {
  const idMeasured = (total.checks.identidade?.de || 0) > 0 || (total.checks.relevancia?.de || 0) > 0;
  return {
    adequacao_capa: total.adequacao_capa?.pct == null ? 'nao_medido' : total.adequacao_capa.pct >= TARGETS.adequacao_capa,
    adequacao_visual: total.adequacao_visual.pct == null ? 'nao_medido' : total.adequacao_visual.pct >= TARGETS.adequacao_visual,
    imagens_incorretas_publicadas: idMeasured ? total.imagens_incorretas_publicadas === 0 : 'nao_medido',
    sem_direito_publicadas: total.sem_direito_publicadas === 0,
  };
}

// Diferença entre duas rodadas (ex.: atual x agente) nas métricas principais. Positivo = subiu.
export function compareVisual(a, b) {
  const p = (x) => (x && typeof x === 'object' ? x.pct : x);
  const keys = ['adequacao_capa', 'adequacao_visual', 'imagens_incorretas', 'sem_direito', 'abstencoes', 'falhas', 'cache_hit', 'custo_medio_usd'];
  const out = Object.fromEntries(keys.map((k) => [k, { antes: p(a[k]) ?? null, depois: p(b[k]) ?? null }]));
  for (const k of Object.keys(b.checks || {})) out[`check:${k}`] = { antes: a.checks?.[k]?.pct ?? null, depois: b.checks[k].pct };
  for (const v of Object.values(out)) v.delta = v.antes != null && v.depois != null ? Math.round((v.depois - v.antes) * 1000) / 1000 : null;
  return out;
}

// Regressão contra a linha de base versionada: métrica boa não pode cair mais de `tol` pontos, ruim não pode subir.
export function visualRegressions(total, base, tol = 2) {
  if (!base) return [];
  const out = [];
  if (base.adequacao_visual?.pct != null && total.adequacao_visual.pct != null && total.adequacao_visual.pct < base.adequacao_visual.pct - tol) {
    out.push(`adequacao_visual ${base.adequacao_visual.pct}% -> ${total.adequacao_visual.pct}%`);
  }
  for (const k of ['imagens_incorretas_publicadas', 'sem_direito_publicadas', 'fatos_sem_evidencia']) {
    if (total[k] > (base[k] ?? 0)) out.push(`${k} ${base[k] ?? 0} -> ${total[k]}`);
  }
  return out;
}
