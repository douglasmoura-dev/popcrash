// Gráfico de valores com referência (Douglas, 15/12: "em números, vc poderia ter usado um gráfico de barras ...
// coloca o GTA 5 e o GTA 6"; no card escolheu buscar o número do outro jogo em fonte de fora, citada). A matéria
// dá o número do assunto ("US$ 3,79 bilhões de receita no primeiro dia"); o título com que ela compara (o outro item
// da comparação de tempo, ex. GTA 5) ganha o número da mesma métrica lido da página dele na Wikipedia, com o veículo
// da nota de rodapé daquela frase (ex. Take-Two, Rockstar). Sem frase com a métrica e o número, nada muda.
// Só o código busca e lê; a IA não escolhe número nem fonte.
import { surfaceBlocks, buildSurface } from './a2ui.mjs';
import { nomeOficial } from './barras-capas.mjs';
import { assuntoComValor } from './ui-first.mjs';

// Métrica do card (rótulo em PT) -> como a referência escreve (EN/PT) e o que conta (moeda ou cópias).
export const METRICAS = [
  { rotulo: /primeiro dia|1º dia|dia de estreia|dia de lançamento/i, ref: /\b(first day|day one|launch day|opening day|first 24 hours|24 hours|twenty-four hours|primeiro dia|24 horas)\b/i, tipo: 'moeda', titulo: 'Receita no primeiro dia' },
  { rotulo: /pr[ée]-?venda|reserva/i, ref: /\b(pre-?orders?|pre-?sales?|pré-?vendas?)\b/i, tipo: 'copias', titulo: 'Cópias em pré-venda' },
];
const ESCALA = { thousand: 1e3, mil: 1e3, million: 1e6, milhao: 1e6, milhoes: 1e6, billion: 1e9, bilhao: 1e9, bilhoes: 1e9 };
const sem = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const num = (s, en) => Number(en ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.'));

// "US$ 3,79 bilhões" / "32,5 milhões" -> { v (unidades), moeda }
export function valorDoCard(valor) {
  const t = sem(valor);
  const m = t.match(/(us\$|\$|r\$)?\s*(\d+(?:[.,]\d+)?)\s*(milhoes|milhao|bilhoes|bilhao|mil)?\b/);
  if (!m) return null;
  return { v: num(m[2], false) * (ESCALA[m[3]] || 1), moeda: m[1] ? 'US$' : '' };
}

// Valor da métrica numa frase da referência (EN ou PT). Moeda: "$800 million", "US$ 1 bilhão". Cópias: "11 million copies".
// Com 2+ quantias ("US$ 800 milhões no primeiro dia e US$ 1 bilhão em três dias"), vale a do trecho (entre vírgula,
// ponto e vírgula ou "e/and") que tem a métrica (ref), se só um trecho tiver métrica e uma quantia; senão fica fora.
const QUANTIA = {
  moeda: /(?:us\$|\$)\s?(\d+(?:[.,]\d+)?)\s?(thousand|million|billion|mil|milhao|milhoes|bilhao|bilhoes)\b/g,
  copias: /(\d+(?:[.,]\d+)?)\s?(thousand|million|milhao|milhoes)\s+(?:de\s+)?(?:copies|units|copias|unidades)\b/g,
};
const quantias = (t, tipo) => [...t.matchAll(QUANTIA[tipo === 'moeda' ? 'moeda' : 'copias'])]
  .map((m) => num(m[1], /thousand|million|billion/.test(m[2])) * ESCALA[m[2]]);
/** @param {string} frase @param {string} tipo @param {RegExp | null} [ref] */
export function valorNaFrase(frase, tipo, ref = null) {
  const t = sem(frase);
  const achados = quantias(t, tipo);
  if (achados.length === 1) return achados[0];
  if (achados.length < 2 || !ref) return null;
  const nosTrechos = t.split(/[,;]|\s(?:and|e)\s/).filter((x) => ref.test(x)).map((x) => quantias(x, tipo))
    .filter((q) => q.length === 1);
  return nosTrechos.length === 1 ? nosTrechos[0][0] : null;
}

// "Em US$" com a escala certa para mostrar: 800e6 -> "US$ 800 milhões"; 3,79e9 -> "US$ 3,79 bilhões".
export function texto(v, moeda) {
  const [div, nome] = v >= 1e9 ? [1e9, 'bilhões'] : v >= 1e6 ? [1e6, 'milhões'] : [1e3, 'mil'];
  const n = Math.round((v / div) * 100) / 100;
  const corpo = `${n.toLocaleString('pt-BR')} ${n === 1 && nome !== 'mil' ? nome.replace('ões', 'ão') : nome}`;
  return moeda ? `${moeda} ${corpo}` : corpo;
}

// Frases do texto da página (HTML do parse da Wikipedia), cada uma com a 1ª nota de rodapé que vem depois dela.
export function frasesComNota(html) {
  const notas = new Map();
  for (const m of String(html).matchAll(/<li id="(cite_note-[^"]+)"[\s\S]*?<\/li>/g)) {
    const link = m[0].match(/class="external[^"]*"[^>]*href="(https:\/\/[^"]+)"|href="(https:\/\/[^"]+)"[^>]*class="external/);
    const url = link?.[1] || link?.[2];
    const veiculo = m[0].replace(/<[^>]+>/g, ' ').match(/(?:^|\s)([A-Z][\w&.\- ]{1,40}?)\.\s/)?.[1];
    if (url) notas.set(m[1], { url: url.replace(/&amp;/g, '&'), veiculo: veiculo?.trim() });
  }
  const out = [];
  for (const p of String(html).matchAll(/<p>([\s\S]*?)<\/p>/g)) {
    const partes = p[1].split(/(<sup[^>]*class="reference"[\s\S]*?<\/sup>)/);
    let frase = '';
    for (const parte of partes) {
      const ref = parte.match(/href="#(cite_note-[^"]+)"/);
      if (ref && frase.trim()) { out.push({ frase: frase.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(), nota: notas.get(ref[1]) }); frase = ''; }
      else if (!ref) frase += parte;
    }
  }
  return out;
}

// Página grande demais não é lida (teto de bytes, lido em pedaços): o worker não segura memória por uma referência.
export const MAX_BYTES = 3_000_000;
export async function jsonLimitado(r, max = MAX_BYTES) {
  if (Number(r.headers?.get?.('content-length') || 0) > max) return null;
  const reader = r.body?.getReader?.();
  if (!reader) return null;
  const partes = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await reader.cancel().catch(() => {}); return null; }
    partes.push(value);
  }
  try { return JSON.parse(Buffer.concat(partes).toString('utf8')); } catch { return null; }
}
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
export async function paginaWikipedia(titulo, lang = 'en') {
  const url = `https://${lang}.wikipedia.org/w/api.php?action=parse&format=json&redirects=1&prop=text&page=${encodeURIComponent(titulo)}`;
  const r = await fetch(url, { headers: { 'User-Agent': 'PopCrashBot/1.0 (+https://www.popcrash.com.br)' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) return null;
  const j = await jsonLimitado(r);
  if (!j) return null;
  const html = j?.parse?.text?.['*'];
  return html ? { html, pagina: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(j.parse.title.replace(/ /g, '_'))}` } : null;
}

// Número da métrica para o título: a frase tem a métrica, uma só quantia do tipo certo e uma nota com link.
const debug = (msg) => process.env.A2UI_DEBUG === '1' && console.log(`[a2ui-debug] referência ${msg}`);
export async function referenciaDe(titulo, metrica, buscar = paginaWikipedia) {
  for (const lang of ['en', 'pt']) {
    const pag = await buscar(titulo, lang).catch(() => null);
    if (!pag) { debug(`"${titulo}" (${lang}): página não encontrada`); continue; }
    debug(`"${titulo}" (${lang}): ${frasesComNota(pag.html).filter((f) => metrica.ref.test(f.frase)).length} frase(s) com "${metrica.titulo}"`);
    for (const { frase, nota } of frasesComNota(pag.html)) {
      if (!metrica.ref.test(frase) || !nota?.url) continue;
      const v = valorNaFrase(frase, metrica.tipo, metrica.ref);
      if (!v) { debug(`"${titulo}" (${lang}): número não lido em "${frase.slice(0, 160)}"`); continue; }
      return { v, url: nota.url, fonte: `${nota.veiculo || host(nota.url)}, via Wikipedia`, frase };
    }
  }
  return null;
}

// Assunto (quem tem o número na matéria) e com quem a matéria compara (outros itens das Barras de tempo).
const folhas = (bs) => bs.flatMap((b) => (Array.isArray(b?.filhos) ? folhas(b.filhos) : [b]));
const comparados = (blocks, assunto) => [...new Set(folhas(blocks).filter((b) => b?.component === 'Barras')
  .flatMap((b) => (b.itens || []).map((i) => i.rotulo)).filter((r) => r && sem(r) !== sem(assunto)))].slice(0, 2);

const MAX_GRAFICOS = 2;

// Card de número com métrica conhecida e valor do mesmo tipo (moeda/cópias); null se não serve.
function metricaDoCard(it) {
  const m = METRICAS.find((x) => x.rotulo.test(it?.rotulo || ''));
  const meu = m && valorDoCard(it.valor);
  return meu && (m.tipo === 'moeda') === Boolean(meu.moeda) ? { m, meu } : null;
}

// Barras assunto x comparados para um card, ou null se nenhuma referência tem o número.
async function graficoDoCard(it, assunto, outros, buscarRef, apos) {
  const alvo = metricaDoCard(it);
  if (!alvo) return null;
  const refs = await Promise.all(outros.map((nome) => buscarRef(nomeOficial(nome), alvo.m).then((ref) => ref && { rotulo: nome, v: ref.v, referencia: { url: ref.url, fonte: ref.fonte } })));
  const itens = refs.filter(Boolean);
  if (!itens.length) return null;
  const todos = [{ rotulo: assunto, v: alvo.meu.v }, ...itens];
  const div = Math.max(...todos.map((x) => x.v)) >= 1e9 ? 1e9 : 1e6;
  return {
    component: 'Barras', titulo: `${alvo.m.titulo}: ${todos.map((x) => x.rotulo).join(' x ')}`, unidade: '',
    itens: todos.map((x) => ({ rotulo: x.rotulo, valor: Math.round((x.v / div) * 1000) / 1000, texto: texto(x.v, alvo.meu.moeda), ...(x.referencia ? { referencia: x.referencia } : {}) })),
    ...(apos !== undefined ? { apos } : {}),
  };
}

// Numeros -> cards que ficaram (se algum) + gráficos dos que viraram barras.
async function trocaNumeros(b, ctx) {
  const resto = [];
  const graficos = [];
  for (const it of b.itens || []) {
    const g = ctx.feitos < MAX_GRAFICOS ? await graficoDoCard(it, ctx.assunto, ctx.outros, ctx.buscarRef, b.apos) : null;
    if (g) { graficos.push(g); ctx.feitos++; } else resto.push(it);
  }
  const cards = resto.length ? [{ ...b, itens: resto, ...(resto.length === 1 ? { porAssunto: true } : {}) }] : [];
  return [...cards, ...graficos];
}

async function trocaLista(lista, ctx) {
  const out = [];
  for (const b of lista) {
    if (Array.isArray(b?.filhos)) out.push({ ...b, filhos: await trocaLista(b.filhos, ctx) });
    else if (b?.component === 'Numeros') out.push(...await trocaNumeros(b, ctx));
    else out.push(b);
  }
  return out;
}

/** Troca cards de Numeros por Barras assunto x comparado quando a referência tem o mesmo número. */
export async function withReferencias(surface, { content = '' } = {}, buscar = paginaWikipedia) {
  const blocks = surfaceBlocks(surface);
  const a = assuntoComValor(String(content).replace(/<[^>]+>/g, ' '));
  const outros = a && blocks.length ? comparados(blocks, a.nome) : [];
  if (!outros.length) return surface;
  // Uma página por título na rodada (as duas métricas leem a mesma página).
  const paginas = new Map();
  const cache = (titulo, lang) => {
    const k = `${lang}:${titulo}`;
    if (!paginas.has(k)) paginas.set(k, buscar(titulo, lang));
    return paginas.get(k);
  };
  const ctx = { assunto: a.nome, outros, feitos: 0, buscarRef: (titulo, m) => referenciaDe(titulo, m, cache) };
  const novos = await trocaLista(blocks, ctx);
  return ctx.feitos ? buildSurface(novos) ?? surface : surface;
}
