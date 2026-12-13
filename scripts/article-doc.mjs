// Generative Article Engine (#93): a matéria como documento editorial declarativo.
// O documento é a fonte da composição (seções com papel narrativo e blocos de primeira classe:
// texto, citação, lista, nota e blocos A2UI do catálogo). Gerado na produção editorial, nunca por visita.
//
// Persistência sem mudança de schema: o documento vai no FIM do content como <!--pcdoc:BASE64URL-->.
// O resto do content continua sendo o HTML legado (com o <!--a2ui:...--> no começo), que é o fallback:
// quem não entende o documento (site atual, busca, newsletter, anti-cópia) lê o content como sempre.
import { surfaceBlocks, splitContent, CATALOG_ID } from './a2ui.mjs';

export const DOC_KIND = 'popcrash.article';
export const DOC_VERSION = 1;

// Intenção da matéria: decide a gramática de seções (o planejador escolhe a composição por ela).
export const INTENCOES = ['noticia', 'lancamento', 'trailer', 'analise', 'comparacao', 'lista', 'bastidores'];
// Papéis narrativos das seções (gramática editorial; #94 usa para o layout).
export const PAPEIS = ['abertura', 'contexto', 'evidencia', 'comparacao', 'explicacao', 'conclusao'];
const GRAMATICA = {
  noticia: ['abertura', 'contexto', 'evidencia', 'conclusao'],
  lancamento: ['abertura', 'evidencia', 'contexto', 'conclusao'],
  trailer: ['abertura', 'evidencia', 'contexto', 'conclusao'],
  analise: ['abertura', 'contexto', 'explicacao', 'evidencia', 'conclusao'],
  comparacao: ['abertura', 'comparacao', 'evidencia', 'conclusao'],
  lista: ['abertura', 'evidencia', 'conclusao'],
  bastidores: ['abertura', 'contexto', 'explicacao', 'conclusao'],
};
// Papel natural de cada bloco A2UI na narrativa.
const PAPEL_DO_BLOCO = {
  FichaJogo: 'evidencia', FichaTitulo: 'evidencia', Numeros: 'evidencia', Barras: 'comparacao', Tabela: 'comparacao',
  Comparacao: 'comparacao', Cronologia: 'contexto', Calendario: 'contexto', Elenco: 'contexto', Destaques: 'conclusao',
  Trailer: 'abertura', Galeria: 'evidencia', Quiz: 'conclusao', Enquete: 'conclusao', Secao: 'evidencia',
};

const LIMITES = { secoes: 12, blocosPorSecao: 30, texto: 4000, a2ui: 6 };
const MARK = /<!--pcdoc:([A-Za-z0-9_-]+)-->\s*$/;
const INLINE = new Set(['strong', 'em', 'b', 'i', 'br']);

const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
// Texto inline: só strong/em/b/i/br, sem atributos; o resto vira texto. "<" solto é escapado.
export function inline(html, max = LIMITES.texto) {
  const s = String(html ?? '')
    .replace(/<\/?([a-z0-9]+)\b[^>]*>/gi, (t, tag) => (INLINE.has(tag.toLowerCase()) ? t.replace(/\s[^>]*?(\/?)>$/, '$1>').toLowerCase() : ' '))
    .replace(/<(?!\/?(?:strong|em|b|i|br)\/?>)/gi, '&lt;')
    .replace(/\s+/g, ' ')
    .trim();
  return s.slice(0, max);
}
const textOfHtml = (h) => String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/\s+/g, ' ').trim();

// Revalida blocos A2UI com o validador do catálogo (o que vem do banco não é confiável).
function a2uiValid(blocos) {
  const comps = blocos.map((b, i) => ({ ...b.bloco, id: `d${i}` }));
  const surface = { version: '1.0', createSurface: { surfaceId: 'materia', catalogId: CATALOG_ID, components: [{ id: 'root', component: 'Column', children: comps.map((c) => c.id) }, ...comps] } };
  return surfaceBlocks(surface);
}

function bloco(b) {
  switch (b?.tipo) {
    case 'texto': { const html = inline(b.html); return textOfHtml(html) ? { tipo: 'texto', html } : null; }
    case 'subtitulo': { const texto = str(b.texto, 140); return texto ? { tipo: 'subtitulo', texto } : null; }
    case 'citacao': { const html = inline(b.html); return textOfHtml(html) ? { tipo: 'citacao', html, ...(str(b.autor, 80) ? { autor: str(b.autor, 80) } : {}) } : null; }
    case 'lista': {
      const itens = (Array.isArray(b.itens) ? b.itens : []).map((x) => inline(x, 600)).filter((x) => textOfHtml(x)).slice(0, 30);
      return itens.length ? { tipo: 'lista', ordenada: b.ordenada === true, itens } : null;
    }
    case 'nota': { const html = inline(b.html); return textOfHtml(html) ? { tipo: 'nota', html } : null; }
    case 'a2ui': return b.bloco && typeof b.bloco === 'object' && typeof b.bloco.component === 'string' ? { tipo: 'a2ui', bloco: b.bloco } : null;
    default: return null;
  }
}

// Valida e normaliza o documento. Inválido = null (o site usa o content legado).
export function validateDoc(doc) {
  if (doc?.kind !== DOC_KIND || doc?.version !== DOC_VERSION || !Array.isArray(doc.secoes)) return null;
  const intencao = INTENCOES.includes(doc.intencao) ? doc.intencao : 'noticia';
  let secoes = doc.secoes.slice(0, LIMITES.secoes).map((s) => ({
    papel: PAPEIS.includes(s?.papel) ? s.papel : 'contexto',
    ...(str(s?.titulo, 140) ? { titulo: str(s.titulo, 140) } : {}),
    blocos: (Array.isArray(s?.blocos) ? s.blocos : []).slice(0, LIMITES.blocosPorSecao).map(bloco).filter(Boolean),
  }));
  // Blocos A2UI: revalidados juntos (limites do catálogo valem para a matéria inteira); inválido cai, o texto fica.
  const used = new Set();
  secoes = secoes.map((s) => ({
    ...s,
    blocos: s.blocos.map((b) => {
      if (b.tipo !== 'a2ui') return b;
      const [ok] = a2uiValid([b]);
      if (!ok || used.has(ok.component) || used.size >= LIMITES.a2ui) return null;
      used.add(ok.component);
      const { apos, ...limpo } = ok; // posição no documento é estrutural
      return { tipo: 'a2ui', bloco: limpo };
    }).filter(Boolean),
  })).filter((s) => s.blocos.length);
  if (!secoes.some((s) => s.blocos.some((b) => b.tipo === 'texto'))) return null;
  return { kind: DOC_KIND, version: DOC_VERSION, intencao, secoes };
}

// Nós de topo do HTML legado: p, h2/h3, ul/ol, blockquote.
function topNodes(html) {
  return [...String(html).matchAll(/<(p|h2|h3|ul|ol|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => ({ tag: m[1].toLowerCase(), inner: m[2] }));
}
const isNota = (inner) => /^\s*<em>\s*(Imagem|Fonte|Foto|Créditos?)\s*:/i.test(inner);

function nodeToBloco(n) {
  if (n.tag === 'h2' || n.tag === 'h3') return { tipo: 'subtitulo', texto: textOfHtml(n.inner) };
  if (n.tag === 'ul' || n.tag === 'ol') return { tipo: 'lista', ordenada: n.tag === 'ol', itens: [...n.inner.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => m[1]) };
  if (n.tag === 'blockquote') return { tipo: 'citacao', html: n.inner.replace(/<\/?p\b[^>]*>/gi, ' ') };
  return isNota(n.inner) ? { tipo: 'nota', html: n.inner } : { tipo: 'texto', html: n.inner };
}

// Planejador editorial determinístico: distribui texto e blocos A2UI nas seções da gramática da intenção.
// blocos: blocos de texto/lista/citação/subtítulo na ordem; a2ui: blocos validados (com "apos" opcional).
/** @param {{ intencao?: string, blocos?: any[], a2ui?: any[] }} [opts] */
export function composeDoc({ intencao = 'noticia', blocos = [], a2ui = [] } = {}) {
  const gram = GRAMATICA[intencao] || GRAMATICA.noticia;
  const notas = blocos.filter((b) => b.tipo === 'nota');
  const corpo = blocos.filter((b) => b.tipo !== 'nota');
  const nPar = corpo.filter((b) => b.tipo !== 'subtitulo').length;
  // Fatias do texto: subtítulo abre seção nova; sem subtítulo, 1º parágrafo = abertura e o resto é dividido.
  const fatias = [];
  let cur = null;
  let par = 0;
  const alvo = Math.max(1, gram.length - 1);
  const porFatia = Math.max(1, Math.ceil((nPar - 1) / alvo));
  for (const b of corpo) {
    const novo = !cur || b.tipo === 'subtitulo' || (b.tipo !== 'subtitulo' && !corpo.some((x) => x.tipo === 'subtitulo') && (par === 1 || (par > 1 && (par - 1) % porFatia === 0)));
    if (novo) { cur = { inicio: par, blocos: [] }; fatias.push(cur); }
    if (b.tipo === 'subtitulo') { cur.titulo = b.texto; continue; }
    cur.blocos.push(b);
    par += 1;
  }
  const secoes = fatias.map((f, i) => ({
    papel: i === 0 ? 'abertura' : i === fatias.length - 1 && fatias.length > 2 ? 'conclusao' : gram[Math.min(i, gram.length - 2)] || 'contexto',
    ...(f.titulo ? { titulo: f.titulo } : {}),
    inicio: f.inicio,
    blocos: f.blocos,
  }));
  // Blocos A2UI: com "apos" entram depois daquele parágrafo; sem, vão para a seção do papel natural.
  // Maior "apos" primeiro: inserir não desloca a posição dos que vêm antes na mesma seção.
  const ordem = [...a2ui].sort((x, y) => (Number.isInteger(y.apos) ? y.apos : -1) - (Number.isInteger(x.apos) ? x.apos : -1));
  for (const b of ordem) {
    const { apos, ...bloco } = b;
    let alvoSec;
    let pos;
    if (Number.isInteger(apos)) {
      alvoSec = [...secoes].reverse().find((s) => s.inicio < Math.max(apos, 1)) || secoes[0];
      pos = Math.min(Math.max(apos - alvoSec.inicio, 0), alvoSec.blocos.length);
    } else {
      const papel = PAPEL_DO_BLOCO[b.component] || 'evidencia';
      alvoSec = secoes.find((s) => s.papel === papel) || secoes[secoes.length - 1];
      pos = papel === 'abertura' ? Math.min(1, alvoSec.blocos.length) : alvoSec.blocos.length;
    }
    if (!alvoSec) continue;
    alvoSec.blocos.splice(pos, 0, { tipo: 'a2ui', bloco });
  }
  if (notas.length && secoes.length) secoes[secoes.length - 1].blocos.push(...notas);
  return validateDoc({ kind: DOC_KIND, version: DOC_VERSION, intencao, secoes: secoes.map(({ inicio, ...s }) => s) });
}

// Intenção inferida da matéria legada (sem IA): trailer, comparação ou notícia.
export function guessIntencao({ title = '', blocks = [] } = {}) {
  const t = title.toLowerCase();
  if (/\b(trailer|teaser|prévia)\b/.test(t) || blocks.some((b) => b.component === 'Trailer')) return 'trailer';
  if (/\b(vs\.?|versus|comparad)/.test(t) || blocks.some((b) => b.component === 'Comparacao')) return 'comparacao';
  if (/\b(lançamentos?|chega|estreia)\b/.test(t)) return 'lancamento';
  return 'noticia';
}

// Migração do legado: content (HTML + superfície A2UI) -> documento. Não perde texto nem blocos válidos.
/** @param {string} content @param {{ title?: string, intencao?: string }} [opts] */
export function fromLegacy(content, { title = '', intencao } = {}) {
  const { html, blocks } = splitContent(stripDoc(content));
  const nodes = topNodes(html);
  const blocos = nodes.map(nodeToBloco);
  return composeDoc({ intencao: intencao || guessIntencao({ title, blocks }), blocos, a2ui: blocks });
}

// HTML de fallback (texto puro do documento, sem os blocos visuais): busca, RSS, newsletter, leitor sem JS.
export function docToHtml(doc) {
  const d = validateDoc(doc);
  if (!d) return '';
  const out = [];
  for (const s of d.secoes) {
    if (s.titulo) out.push(`<h2>${s.titulo.replace(/</g, '&lt;')}</h2>`);
    for (const b of s.blocos) {
      if (b.tipo === 'texto' || b.tipo === 'nota') out.push(`<p>${b.html}</p>`);
      else if (b.tipo === 'citacao') out.push(`<blockquote>${b.html}</blockquote>`);
      else if (b.tipo === 'lista') { const t = b.ordenada ? 'ol' : 'ul'; out.push(`<${t}>${b.itens.map((i) => `<li>${i}</li>`).join('')}</${t}>`); }
      else if (b.tipo === 'subtitulo') out.push(`<h3>${b.texto.replace(/</g, '&lt;')}</h3>`);
    }
  }
  return out.join('');
}

// Texto corrido do documento (para checagens e testes de "sem perda").
export const docText = (doc) => textOfHtml(docToHtml(doc));

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64url');
const unb64 = (s) => Buffer.from(s, 'base64url').toString('utf8');

export const stripDoc = (content = '') => String(content || '').replace(MARK, '');
// Grava o documento no fim do content (troca o que existir). Documento inválido não é gravado.
export function withDoc(content, doc) {
  const body = stripDoc(content);
  const d = validateDoc(doc);
  return d ? `${body}<!--pcdoc:${b64(JSON.stringify(d))}-->` : body;
}
// Lê o documento do content; sem marcador ou corrompido -> migra o legado na hora (fallback sem perda).
/** @param {string} content @param {{ title?: string, intencao?: string }} [opts] */
export function readDoc(content, opts = {}) {
  const m = String(content || '').match(MARK);
  if (m) {
    try {
      const d = validateDoc(JSON.parse(unb64(m[1])));
      if (d) return { doc: d, origem: 'documento' };
    } catch { /* cai para o legado */ }
  }
  return { doc: fromLegacy(content, opts), origem: 'legado' };
}
