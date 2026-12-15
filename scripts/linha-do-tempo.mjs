// Linha do tempo do assunto (Douglas, 15/12, no card: "Linha do tempo do GTA 6"). Os cards "32,5 milhões de cópias
// em pré-venda" e "US$ 3,79 bilhões no primeiro dia" viram um gráfico de linhas com os marcos da matéria
// (pré-venda, 1º dia, N dias): uma linha de cópias e outra de receita, cada uma no seu eixo. Só números da
// matéria; marco sem número fica vazio. Só o código monta (a IA não dá valor nem marco).
import { METRICAS, valorDoCard, texto } from './referencia.mjs';
import { surfaceBlocks, buildSurface } from './a2ui.mjs';
import { assuntoComValor } from './ui-first.mjs';

const sem = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const ESC = { milhao: 1e6, milhoes: 1e6, bilhao: 1e9, bilhoes: 1e9 };
const PRE = METRICAS.find((m) => m.tipo === 'copias');
const DIA1 = METRICAS.find((m) => m.tipo === 'moeda');

// "GTA 6 já vendeu 60 milhões de cópias ... 21 dias após o lançamento": a frase tem o assunto, uma quantia de
// cópias e um prazo em dias. Duas quantias ou dois prazos: ambíguo, fica fora.
export function copiasEmDias(content, assunto) {
  const nome = sem(assunto);
  const txt = String(content).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  for (const f of txt.split(/(?<=[.!?])\s+/)) {
    const t = sem(f);
    if (!nome || !t.includes(nome)) continue;
    const q = [...t.matchAll(/(\d+(?:,\d+)?)\s(milhao|milhoes|bilhao|bilhoes)\s+de\s+copias\b/g)];
    const d = [...t.matchAll(/\b(?:em|apos|depois de)?\s*(\d{1,4})\s+dias\b/g)];
    if (q.length !== 1 || d.length !== 1) continue;
    const dias = Number(d[0][1]);
    if (dias < 2) continue;
    return { v: Number(q[0][1].replace(',', '.')) * ESC[q[0][2]], dias };
  }
  return null;
}

const doCard = (it, m) => {
  if (!m.rotulo.test(it?.rotulo || '')) return null;
  const v = valorDoCard(it.valor);
  return v && (m.tipo === 'moeda') === Boolean(v.moeda) ? v : null;
};

/** Numeros com cópias da pré-venda + frase "N milhões de cópias em D dias" (e, se houver, receita do 1º dia)
 * -> { grafico, resto }. A linha de cópias precisa de 2 pontos; sem isso, null. */
export function linhaDoTempo(b, assunto, content) {
  const itens = b?.itens || [];
  const pre = itens.find((it) => doCard(it, PRE));
  const dia1 = itens.find((it) => doCard(it, DIA1));
  const marco = pre && assunto ? copiasEmDias(content, assunto) : null;
  if (!marco) return null;
  const vPre = doCard(pre, PRE).v;
  const vDia1 = dia1 ? doCard(dia1, DIA1) : null;
  const rotulos = ['Pré-venda', ...(vDia1 ? ['1º dia'] : []), `${marco.dias} dias`];
  const serie = (nome, unidade, valores, moeda) => ({ nome, unidade, valores, textos: valores.map((v) => (v === null ? '' : texto(v, moeda))) });
  const series = [
    serie('Cópias', 'cópias', vDia1 ? [vPre, null, marco.v] : [vPre, marco.v], ''),
    ...(vDia1 ? [serie('Receita', vDia1.moeda, [null, vDia1.v, null], vDia1.moeda)] : []),
  ];
  return {
    grafico: {
      component: 'Linhas', titulo: `${assunto}: da pré-venda aos ${marco.dias} dias`, unidade: '', forma: 'linha', marcos: true,
      ...(series.length === 2 ? { eixos: 'duplo' } : {}), rotulos, series, ...(b.apos !== undefined ? { apos: b.apos } : {}),
    },
    resto: itens.filter((it) => it !== pre && it !== dia1),
  };
}

// Numeros -> Linhas de marcos (+ cards que sobraram), em qualquer profundidade.
function troca(lista, assunto, content, feito) {
  return lista.flatMap((b) => {
    if (Array.isArray(b?.filhos)) return [{ ...b, filhos: troca(b.filhos, assunto, content, feito) }];
    if (b?.component !== 'Numeros' || feito.n) return [b];
    const r = linhaDoTempo(b, assunto, content);
    if (!r) return [b];
    feito.n++;
    const cards = r.resto.length ? [{ ...b, itens: r.resto, ...(r.resto.length === 1 ? { porAssunto: true } : {}) }] : [];
    return [...cards, r.grafico];
  });
}

/** Etapa do enrichSurface: um gráfico de marcos por matéria, antes das referências. */
export function withLinhaDoTempo(surface, { content = '' } = {}) {
  const blocks = surfaceBlocks(surface);
  const a = blocks.length ? assuntoComValor(String(content).replace(/<[^>]+>/g, ' ')) : null;
  if (!a) return surface;
  const feito = { n: 0 };
  const novos = troca(blocks, a.nome, content, feito);
  return feito.n ? buildSurface(novos) ?? surface : surface;
}
