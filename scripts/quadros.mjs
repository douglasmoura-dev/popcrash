// Quadros (blocos A2UI) no trabalho do juiz: ler, corrigir texto e tirar um quadro inteiro (26/12: o texto era corrigido e o
// quadro ia ao ar com o erro antigo). O marcador <!--a2ui:...--> e o documento <!--pcdoc:...--> são base64url, por isso a
// troca é feita no JSON decodificado e o resultado passa de novo pela validação do catálogo.
import { buildSurface, readSurface, splitContent, stripSurface, surfaceBlocks, withSurface } from './a2ui.mjs';
import { readDoc, stripDoc, withDoc } from './article-doc.mjs';

const INTERNOS = new Set(['id', 'component', 'children', 'evidencias', '@metadata', 'imagem', 'imagens', 'url', 'src', 'slug', 'videoId', 'apos', 'iso', 'version', 'surfaceId', 'catalogId']);

const textos = (v) => {
  if (typeof v === 'string' || typeof v === 'number') return [String(v)];
  if (Array.isArray(v)) return v.map((x) => textos(x).join(', ')).filter(Boolean);
  if (v && typeof v === 'object') return Object.entries(v).filter(([k]) => !INTERNOS.has(k)).map(([k, x]) => [k, textos(x).join(' / ')]).filter(([, t]) => t).map(([k, t]) => `${k}: ${t}`);
  return [];
};

const temDoc = (content) => stripDoc(content) !== String(content || '');

/** Um texto por quadro, numerado como o `tirar-quadro` espera. */
export const lerQuadros = (content) => splitContent(content).blocks.map((b, i) => `${i + 1}. ${b.component} | ${textos(b).join(' | ')}`.replace(/[\p{Cc}\p{Cf}]/gu, ' ').slice(0, 900));

function trocaValores(v, de, para, conta) {
  if (typeof v === 'string') { const p = v.split(de); conta.n += p.length - 1; return p.join(para); }
  if (Array.isArray(v)) return v.map((x) => trocaValores(x, de, para, conta));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, INTERNOS.has(k) && k !== 'children' ? x : trocaValores(x, de, para, conta)]));
  return v;
}

/** Troca o texto exato no HTML e nos quadros. Se a troca invalidar um quadro, para com erro em vez de sumir com ele. */
export function trocaNoConteudo(content, de, para) {
  // Texto puro: a troca não abre caminho para tag nem para comentário (marcador) novo no corpo.
  if (/[<>]/.test(para)) throw new Error('o texto novo não pode ter < ou >');
  const conta = { n: 0 };
  const original = String(content ?? '');
  const surface = readSurface(original);
  const doc = temDoc(original) ? readDoc(original).doc : null;
  const html = stripDoc(stripSurface(original));
  // O que sobra do HTML não tem base64, então a troca nunca corta um marcador no meio.
  const partes = html.split(de);
  conta.n += partes.length - 1;
  let out = original.replace(html, () => partes.join(para));
  if (surface) {
    const nova = { ...surface, createSurface: { ...surface.createSurface, components: (surface.createSurface?.components || []).map((c) => (c?.id === 'root' ? c : trocaValores(c, de, para, conta))) } };
    const blocos = surfaceBlocks(nova); // revalidados pelo catálogo: só props conhecidas e texto puro
    if (blocos.length !== surfaceBlocks(surface).length) throw new Error('a troca invalida um quadro: use tirar-quadro');
    if (conta.n > partes.length - 1) out = withSurface(out, buildSurface(blocos));
  }
  if (doc) out = withDoc(out, trocaValores(doc, de, para, { n: 0 }));
  return { content: out, n: conta.n };
}

/** Tira o quadro de número n (o do `lerQuadros`). O documento é descartado: a página volta ao texto com os quadros que ficaram. */
export function semQuadro(content, n) {
  const { blocks } = splitContent(content);
  if (!Number.isInteger(n) || n < 1 || n > blocks.length) throw new Error(`quadro ${n} não existe (há ${blocks.length})`);
  return withSurface(stripDoc(content), buildSurface(blocks.filter((_, i) => i !== n - 1)));
}
