// Generative Article Engine (#93): a matéria como documento editorial declarativo.
// O documento é a fonte da composição (seções com papel narrativo e blocos de primeira classe:
// texto, citação, lista, nota e blocos A2UI do catálogo). Gerado na produção editorial, nunca por visita.
//
// Persistência sem mudança de schema: o documento vai no FIM do content como <!--pcdoc:BASE64URL-->.
// O resto do content continua sendo o HTML legado (com o <!--a2ui:...--> no começo), que é o fallback:
// quem não entende o documento (site atual, busca, newsletter, anti-cópia) lê o content como sempre.
import { surfaceBlocks, splitContent, CATALOG_ID } from './a2ui.mjs';
import { anchorOpen } from './padrao-editorial.mjs';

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
  Trailer: 'abertura', Galeria: 'evidencia', Ilustracao: 'evidencia', Quiz: 'conclusao', Enquete: 'conclusao', Secao: 'evidencia', Abas: 'evidencia', Acordeao: 'evidencia', Carrossel: 'evidencia', Passos: 'evidencia', Mapa: 'evidencia',
  // Blocos #85-#92: Requisitos, Premiacao e HistoricoPrecos ficam no padrão (evidencia).
  Rumores: 'contexto', Episodios: 'contexto', Recomendacoes: 'conclusao', Patches: 'contexto', TierList: 'conclusao', Objetos: 'contexto', Cenas: 'evidencia',
  Variacao: 'evidencia', Proporcao: 'evidencia', Medidor: 'evidencia', BarrasEmpilhadas: 'evidencia',
};

// Limites por matéria (protegem o render e o tamanho do content, nunca cortam texto de matéria normal):
// secoes: 12 (matéria longa tem ~6); blocosPorSecao: 30; texto: 4000 caracteres por parágrafo;
// a2ui: 6 = LIMITS.maxBlocks do catálogo A2UI (#82).
const LIMITES = { secoes: 12, blocosPorSecao: 30, texto: 4000, a2ui: 6 };

/** @typedef {{ component: string, apos?: number, [k: string]: unknown }} A2uiBloco */
/** @typedef {{ tipo: string, html?: string, texto?: string, autor?: string, ordenada?: boolean, itens?: string[], bloco?: A2uiBloco }} Bloco */
const MARK = /<!--pcdoc:([A-Za-z0-9_-]+)-->\s*$/;
const INLINE = new Set(['strong', 'em', 'b', 'i', 'br']);

const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
// Texto inline: só strong/em/b/i/br sem atributos e <a href> de link permitido (padrao-editorial.mjs); o resto vira texto. "<" solto é escapado.
export function inline(html, max = LIMITES.texto) {
  const s = String(html ?? '')
    .replace(/<\/?([a-z0-9]+)\b[^>]*>/gi, (t, tag) => {
      const low = tag.toLowerCase();
      if (low === 'a') return t.startsWith('</') ? '</a>' : anchorOpen(t) ?? ' ';
      return INLINE.has(low) ? t.replace(/\s[^>]*?(\/?)>$/, '$1>').toLowerCase() : ' ';
    })
    .replace(/<(?!\/?(?:strong|em|b|i|br)\/?>|a href="[^"<>]*">|\/a>)/gi, '&lt;')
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

const comTexto = (b) => (textOfHtml(b.html) ? b : null);
const opcional = (k, v) => (v ? { [k]: v } : {});
const BLOCOS = {
  texto: (b) => comTexto({ tipo: 'texto', html: inline(b.html) }),
  nota: (b) => comTexto({ tipo: 'nota', html: inline(b.html) }),
  citacao: (b) => comTexto({ tipo: 'citacao', html: inline(b.html), ...opcional('autor', str(b.autor, 80)) }),
  subtitulo: (b) => (str(b.texto, 140) ? { tipo: 'subtitulo', texto: str(b.texto, 140) } : null),
  lista: (b) => {
    const itens = (Array.isArray(b.itens) ? b.itens : []).map((x) => inline(x, 600)).filter(textOfHtml).slice(0, 30);
    return itens.length ? { tipo: 'lista', ordenada: b.ordenada === true, itens } : null;
  },
  a2ui: (b) => (typeof b.bloco?.component === 'string' ? { tipo: 'a2ui', bloco: b.bloco } : null),
};
/** @param {Bloco} b @returns {Bloco | null} */
const bloco = (b) => (Object.hasOwn(BLOCOS, b?.tipo) ? BLOCOS[b.tipo](b) : null);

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

// Fatias do texto: subtítulo abre seção nova; sem subtítulo, o 1º parágrafo é a abertura e o resto é dividido
// em partes iguais pelas seções da gramática. "inicio" = parágrafos antes da fatia.
function fatiar(corpo, nSecoes) {
  const temSub = corpo.some((b) => b.tipo === 'subtitulo');
  const nPar = corpo.filter((b) => b.tipo !== 'subtitulo').length;
  const porFatia = Math.max(1, Math.ceil((nPar - 1) / Math.max(1, nSecoes - 1)));
  const corta = (par) => !temSub && (par === 1 || (par > 1 && (par - 1) % porFatia === 0));
  return corpo.reduce((fatias, b) => {
    const par = fatias.reduce((n, f) => n + f.blocos.length, 0);
    const novo = !fatias.length || b.tipo === 'subtitulo' || corta(par);
    const atual = novo ? { inicio: par, blocos: [] } : fatias[fatias.length - 1];
    const prox = b.tipo === 'subtitulo' ? { ...atual, titulo: b.texto } : { ...atual, blocos: [...atual.blocos, b] };
    return novo ? [...fatias, prox] : [...fatias.slice(0, -1), prox];
  }, []);
}

// Papel de cada fatia pela gramática: primeira = abertura, última (com 3+) = conclusão.
function papelDa(i, total, gram) {
  if (i === 0) return 'abertura';
  if (i === total - 1 && total > 2) return 'conclusao';
  return gram[Math.min(i, gram.length - 2)] || 'contexto';
}

// Onde entra um bloco A2UI: com "apos", depois daquele parágrafo; sem, no fim da seção do papel natural.
function destino(b, secoes) {
  if (Number.isInteger(b.apos)) {
    const i = secoes.map((s) => s.inicio < Math.max(b.apos, 1)).lastIndexOf(true);
    const sec = Math.max(i, 0);
    return { sec, pos: Math.min(Math.max(b.apos - secoes[sec].inicio, 0), secoes[sec].blocos.length) };
  }
  const papel = PAPEL_DO_BLOCO[b.component] || 'evidencia';
  const i = secoes.findIndex((s) => s.papel === papel);
  const sec = i >= 0 ? i : secoes.length - 1;
  return { sec, pos: papel === 'abertura' ? Math.min(1, secoes[sec].blocos.length) : secoes[sec].blocos.length };
}

// Insere sem mutar: devolve seções novas.
function inserir(secoes, b) {
  const { apos, ...bloco } = b;
  const { sec, pos } = destino(b, secoes);
  return secoes.map((s, i) => (i === sec ? { ...s, blocos: [...s.blocos.slice(0, pos), { tipo: 'a2ui', bloco }, ...s.blocos.slice(pos)] } : s));
}

// Maior "apos" primeiro: inserir não desloca a posição dos que vêm antes na mesma seção.
const aposDe = (b) => (Number.isInteger(b.apos) ? b.apos : -1);

// Planejador editorial determinístico: distribui texto e blocos A2UI nas seções da gramática da intenção.
/** @param {{ intencao?: string, blocos?: Bloco[], a2ui?: A2uiBloco[] }} [opts] */
export function composeDoc({ intencao = 'noticia', blocos = [], a2ui = [] } = {}) {
  const gram = GRAMATICA[intencao] || GRAMATICA.noticia;
  const fatias = fatiar(blocos.filter((b) => b.tipo !== 'nota'), gram.length);
  if (!fatias.length) return null;
  const base = fatias.map((f, i) => ({ papel: papelDa(i, fatias.length, gram), ...opcional('titulo', f.titulo), inicio: f.inicio, blocos: f.blocos }));
  const comA2ui = [...a2ui].sort((x, y) => aposDe(y) - aposDe(x)).reduce(inserir, base);
  const notas = blocos.filter((b) => b.tipo === 'nota');
  const secoes = comA2ui.map(({ inicio, ...s }, i) => (i === comA2ui.length - 1 ? { ...s, blocos: [...s.blocos, ...notas] } : s));
  return validateDoc({ kind: DOC_KIND, version: DOC_VERSION, intencao, secoes });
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
const esc = (t) => t.replace(/</g, '&lt;');
const lista = (b) => { const t = b.ordenada ? 'ol' : 'ul'; return `<${t}>${b.itens.map((i) => `<li>${i}</li>`).join('')}</${t}>`; };
const HTML = {
  texto: (b) => `<p>${b.html}</p>`,
  nota: (b) => `<p>${b.html}</p>`,
  citacao: (b) => `<blockquote>${b.html}</blockquote>`,
  subtitulo: (b) => `<h3>${esc(b.texto)}</h3>`,
  lista,
  a2ui: () => '',
};
export function docToHtml(doc) {
  const d = validateDoc(doc);
  if (!d) return '';
  return d.secoes.map((s) => (s.titulo ? `<h2>${esc(s.titulo)}</h2>` : '') + s.blocos.map((b) => HTML[b.tipo](b)).join('')).join('');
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

// Usado pelo fill-news na gravação da matéria nova. formato = formatFor() de scripts/gj-rollout.mjs:
// 'generativo' grava o documento no fim do content; 'sombra' só monta (para avaliar e logar); 'legado' não mexe.
// Documento inválido nunca é gravado: o content fica como veio.
/**
 * @param {string} content HTML legado já sanitizado (com a superfície A2UI, se houver)
 * @param {string} formato 'legado' | 'sombra' | 'generativo'
 * @param {{ title?: string, intencao?: string }} [opts]
 * @returns {{ content: string, doc: object | null }} content a gravar e o documento montado (null em 'legado')
 */
export function applyFormat(content, formato, opts = {}) {
  if (formato !== 'generativo' && formato !== 'sombra') return { content, doc: null };
  const doc = fromLegacy(content, opts);
  return { content: formato === 'generativo' && doc ? withDoc(content, doc) : content, doc };
}
