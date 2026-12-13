// Eval de matéria completa do Generative Journalism (#97), sem IA e determinístico.
// Avalia a matéria inteira, não só os blocos: narrativa, adequação visual, composição, factualidade,
// acessibilidade, SEO e performance; no conjunto, diversidade de layouts. Serve para o formato legado
// (só texto), o atual (texto + blocos A2UI) e o generativo (#93), comparando os três na mesma fixture.
import { aiCliches, MAX_CLICHES } from '../ai-style.mjs';
import { scoreItem } from './a2ui-score.mjs';
import { numberInText } from './visual.mjs';

export const DIMENSIONS = ['narrativa', 'visual', 'composicao', 'factualidade', 'acessibilidade', 'seo', 'performance'];
const INTERACTIVE = new Set(['Trailer', 'Galeria', 'Quiz', 'Enquete']);

const plain = (html = '') => String(html).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const paragraphs = (html = '') => [...String(html).matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => plain(m[1])).filter((p) => p && !/^Imagem:/i.test(p));
const words = (t) => (t.match(/\p{L}[\p{L}\d'-]*/gu) || []).length;

// Números do texto que não estão na fonte (fato inventado). Sem fonte não dá para conferir: 0.
export function inventedNumbers(html, source) {
  if (!source) return [];
  const nums = plain(html).match(/\d[\d.,]*/g) || [];
  return [...new Set(nums.map((n) => n.replace(/[.,]$/, '')))].filter((n) => !numberInText(n, source));
}

// Assinatura do layout: sequência de blocos na posição em que entram no texto (para medir diversidade).
export function layoutSignature(blocks = [], nParagraphs = 0) {
  if (!blocks.length) return 'texto';
  const at = blocks.map((b, i) => (Number.isInteger(b.apos) ? Math.min(b.apos, nParagraphs) : Math.round(((i + 1) * nParagraphs) / (blocks.length + 1))));
  const zone = (p) => (p <= 1 ? 'abertura' : p >= nParagraphs - 1 ? 'fecho' : 'meio');
  return blocks.map((b, i) => `${zone(at[i])}:${b.component}`).join('>');
}

// item: { id, niche, title, excerpt, html, blocks, source?, cover_alt?, needs? }
export function scoreArticle(item) {
  const html = String(item.html || '');
  const blocks = item.blocks || [];
  const ps = paragraphs(html);
  const text = plain(html);
  const lead = ps[0] || '';
  const visual = scoreItem({ ...item, blocks });
  const invented = inventedNumbers(html, item.source);
  const positions = blocks.map((b) => b.apos).filter(Number.isInteger);
  const headings = [...html.matchAll(/<h([1-6])\b/gi)].map((m) => Number(m[1]));
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);

  const checks = {
    narrativa: {
      paragrafos_4_a_7: ps.length >= 4 && ps.length <= 7,
      lide_direto: lead.length >= 60 && lead.length <= 420,
      sem_cliches_ia: aiCliches(text).length <= MAX_CLICHES,
      sem_paragrafo_repetido: new Set(ps.map((p) => p.toLowerCase())).size === ps.length,
      paragrafos_curtos: ps.every((p) => p.length <= 900),
    },
    visual: {
      adequado: visual.eligible ? visual.correct : !visual.unnecessary,
      blocos_validos: visual.valid,
    },
    composicao: {
      // Cards demais viram "parede de widgets": no máximo 1 bloco a cada 2 parágrafos.
      sem_excesso_de_blocos: blocks.length <= Math.max(1, Math.ceil(ps.length / 2)),
      sem_blocos_colados: new Set(positions).size === positions.length,
      posicao_dentro_do_texto: positions.every((p) => p >= 1 && p <= ps.length),
      sem_componente_repetido: new Set(blocks.map((b) => b.component)).size === blocks.length,
    },
    factualidade: {
      numeros_do_texto_na_fonte: invented.length === 0,
      numeros_dos_blocos_no_texto: visual.unsupported === 0,
      sem_duplicacao: !visual.duplicated,
    },
    acessibilidade: {
      imagens_com_alt: imgs.every((t) => /\balt="[^"]+"/i.test(t)),
      capa_com_alt: item.cover_alt === undefined || String(item.cover_alt).trim().length >= 5,
      titulos_em_ordem: headings.every((h, i) => h >= 2 && (i === 0 ? h === 2 : h <= headings[i - 1] + 1)),
      video_com_titulo: blocks.filter((b) => b.component === 'Trailer').every((b) => String(b.titulo || '').trim()),
    },
    seo: {
      titulo_30_a_110: item.title?.length >= 30 && item.title.length <= 110,
      resumo_70_a_200: String(item.excerpt || '').length >= 70 && String(item.excerpt || '').length <= 200,
      sem_h1_no_corpo: !headings.includes(1),
      texto_minimo_120_palavras: words(text) >= 120,
    },
    performance: {
      ate_6_blocos: blocks.length <= 6,
      ate_2_interativos: blocks.filter((b) => INTERACTIVE.has(b.component)).length <= 2,
      html_ate_30kb: Buffer.byteLength(html) <= 30 * 1024,
    },
  };
  const dims = Object.fromEntries(DIMENSIONS.map((d) => [d, Object.values(checks[d]).every(Boolean)]));
  return {
    id: item.id,
    niche: item.niche || '?',
    eligible: visual.eligible,
    checks,
    dims,
    ok: Object.values(dims).every(Boolean),
    valid: visual.valid,
    duplicated: visual.duplicated,
    invented: invented.length + visual.unsupported,
    layout: layoutSignature(blocks, ps.length),
  };
}

const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const ratio = (ok, de) => ({ ok, de, pct: pct(ok, de) });

// Métricas com denominadores, no total e por nicho.
/** @returns {{ total: Record<string, any>, por_nicho: Record<string, Record<string, any>> }} */
export function aggregateArticles(scores) {
  /** @returns {Record<string, any>} */
  const calc = (rows) => {
    const el = rows.filter((r) => r.eligible);
    const withBlocks = rows.filter((r) => r.layout !== 'texto');
    return {
      materias: rows.length,
      elegiveis: el.length,
      aprovadas: ratio(rows.filter((r) => r.ok).length, rows.length),
      ...Object.fromEntries(DIMENSIONS.map((d) => [d, ratio(rows.filter((r) => r.dims[d]).length, rows.length)])),
      adequacao_visual_elegiveis: ratio(el.filter((r) => r.dims.visual).length, el.length),
      validade: ratio(rows.filter((r) => r.valid).length, rows.length),
      duplicacoes: rows.filter((r) => r.duplicated).length,
      fatos_inventados: rows.reduce((s, r) => s + r.invented, 0),
      // Diversidade: layouts distintos entre as matérias com blocos (1 = cada uma tem composição própria).
      diversidade_layouts: ratio(new Set(withBlocks.map((r) => r.layout)).size, withBlocks.length),
    };
  };
  const niches = [...new Set(scores.map((s) => s.niche))].sort();
  return { total: calc(scores), por_nicho: Object.fromEntries(niches.map((n) => [n, calc(scores.filter((s) => s.niche === n))])) };
}

// Metas do #97: ≥95% de adequação visual em elegíveis, 100% de schema válido, zero invenções e zero duplicações.
export const TARGETS = { adequacao_visual_elegiveis: 95, validade: 100, fatos_inventados: 0, duplicacoes: 0 };
export function checkTargets(total) {
  return {
    adequacao_visual_elegiveis: (total.adequacao_visual_elegiveis.pct ?? 100) >= TARGETS.adequacao_visual_elegiveis,
    validade: (total.validade.pct ?? 100) >= TARGETS.validade,
    fatos_inventados: total.fatos_inventados === TARGETS.fatos_inventados,
    duplicacoes: total.duplicacoes === TARGETS.duplicacoes,
  };
}

// Regressão contra uma linha de base (ou contra o formato legado): nenhuma métrica pode cair mais de `tol` pontos
// e nenhuma contagem ruim pode subir.
export function articleRegressions(total, base, tol = 2) {
  if (!base) return [];
  const out = [];
  for (const k of ['aprovadas', ...DIMENSIONS, 'adequacao_visual_elegiveis', 'validade']) {
    const a = base[k]?.pct, b = total[k]?.pct;
    if (a != null && b != null && b < a - tol) out.push(`${k} ${a}% -> ${b}%`);
  }
  for (const k of ['duplicacoes', 'fatos_inventados']) if ((total[k] ?? 0) > (base[k] ?? 0)) out.push(`${k} ${base[k] ?? 0} -> ${total[k]}`);
  return out;
}

// Variantes de formato de uma fixture: legado = só texto; atual = texto + blocos; generativo quando a fixture tiver.
/** @returns {Record<string, any>} */
export function formats(item) {
  /** @type {Record<string, any>} */
  const out = { legado: { ...item, blocks: [] }, atual: item };
  if (item.generativo) out.generativo = { ...item, ...item.generativo };
  return out;
}
