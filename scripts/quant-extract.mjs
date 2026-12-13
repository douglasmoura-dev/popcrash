// Fallback visual determinístico (#137): quando o modelo não propõe a comparação, o motor procura na fonte
// frases do tipo "X passou de A para B" e monta um bloco Variacao. Nada é inventado: a candidata passa pelo
// mesmo validador dos blocos da IA (valores na fonte e no texto da matéria, mesma unidade), e o cálculo é do código.

const NUM = String.raw`\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?`;
const CUR = String.raw`(?:R\$|US\$|\$|€|£)`;
const UNIT = String.raw`%|mil(?:h(?:ão|ões|oes))?|bilh(?:ão|ões|oes)|trilh(?:ão|ões|oes)|fps|ms|segundos?|minutos?|horas?|dias?|GB|TB|MB|GHz|MHz|W|tokens?(?:\/s)?|pontos|anos?`;
const VAL = String.raw`(${CUR})?\s?(${NUM})\s?(${UNIT})?`;
const VERB = String.raw`(?:passou|passaram|subiu|subiram|caiu|caíram|cresceu|cresceram|aumentou|aumentaram|diminuiu|diminuíram|saltou|saltaram|foi|foram|recuou|recuaram|baixou|baixaram|reduziu|reduziram|evoluiu|evoluíram)`;
// "<assunto> <verbo> de <valor> (em 2024) para <valor> (em 2025)"
const RE = new RegExp(String.raw`([\p{L}\p{N}][\p{L}\p{N} ]{2,60}?)\s+${VERB}\s+(?:de\s+)?${VAL}(?:\s+(?:em|no|na)\s+(\d{4}|[\p{L}\p{N} ]{2,20}?))?\s+(?:para|a)\s+${VAL}(?:\s+(?:em|no|na)\s+(\d{4}))?`, 'giu');

const toNum = (s) => Number(String(s).replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
const STOP = new Set(['a', 'o', 'as', 'os', 'de', 'do', 'da', 'dos', 'das', 'que', 'e', 'em', 'no', 'na', 'com', 'por', 'um', 'uma', 'seu', 'sua']);
// Assunto: as últimas palavras antes do verbo, sem artigos soltos nas pontas.
function metricaOf(raw) {
  const w = raw.trim().split(/\s+/).slice(-4);
  while (w.length && STOP.has(w[0].toLowerCase())) w.shift();
  return w.join(' ');
}
const unidadeOf = (cur, unit) => [cur, unit].filter(Boolean).join(' ').trim();

/** Candidatas a Variacao tiradas da fonte (sem validação; quem chama passa por validBlocks). */
export function variacaoCandidates(source = '') {
  const text = String(source).replace(/\s+/g, ' ');
  const out = [];
  for (const m of text.matchAll(RE)) {
    const [, assunto, c1, n1, u1, quando1, c2, n2, u2, quando2] = m;
    const unidade = unidadeOf(c1 || c2, u1 || u2);
    // Unidade diferente nos dois lados (ex.: "800 mil para 1,2 milhão") não é comparável direto.
    if ((u1 || '') !== (u2 || '') && u1 && u2) continue;
    if ((c1 || '') !== (c2 || '') && c1 && c2) continue;
    const metrica = metricaOf(assunto);
    if (metrica.length < 3) continue;
    const anos = /^\d{4}$/.test(quando1 || '') && /^\d{4}$/.test(quando2 || '');
    out.push({
      component: 'Variacao',
      titulo: metrica.charAt(0).toUpperCase() + metrica.slice(1),
      antes: anos ? quando1 : 'Antes',
      depois: anos ? quando2 : 'Depois',
      itens: [{ metrica, antes: toNum(n1), depois: toNum(n2), ...(unidade ? { unidade } : {}) }],
    });
  }
  return out.slice(0, 3);
}

/**
 * Fallbacks determinísticos do motor (assinatura comum): blocos candidatos a partir do texto, sem IA.
 * Quem chama valida (validBlocks com a fonte) e planeja (planBlocks); aqui só se propõe.
 * @param {{ source?: string, html?: string, title?: string, niche?: string }} input
 */
export function fromText({ source = '', html = '' } = {}) {
  return variacaoCandidates(source || String(html).replace(/<[^>]+>/g, ' '));
}

// Blocos da IA + fallbacks do motor para o que a IA não montou (um de cada componente; a validação decide).
export function comFallback(blocos, ctx = {}) {
  const tem = new Set(blocos.map((b) => b?.component));
  return [...blocos, ...fromText(ctx).filter((b) => !tem.has(b.component))];
}
