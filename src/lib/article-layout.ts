// Visual storytelling (#94): gramática de layout da matéria generativa.
// Cada seção vira uma sequência de itens de layout, decidida pelo papel narrativo e pelo tipo de bloco,
// sem template fixo por nicho. Regras de ritmo:
//   - abertura: 1º parágrafo é o lede (maior); mídia (Trailer/Galeria) logo depois dele, larga;
//   - blocos compactos seguidos (ficha, números, destaques) viram um grupo lado a lado (até 2), não uma pilha de cards;
//   - blocos largos (tabela, barras, comparação, cronologia, mídia) ocupam a largura toda, sozinhos;
//   - no máximo 2 blocos visuais por seção sem texto entre eles: o excedente cai (o texto nunca cai);
//   - resumo: Destaques ("Em resumo") sobe para o topo, logo depois do lede, sozinho e largo (resumoNoTopo).
type Bloco = Record<string, any>;
export type Item =
  | { tipo: 'texto'; blocos: Bloco[]; lede?: boolean }
  | { tipo: 'visual'; bloco: Bloco; largura: 'largo' | 'compacto' | 'resumo' }
  | { tipo: 'grupo'; blocos: Bloco[] }
  | { tipo: 'outro'; bloco: Bloco };

const LARGOS = new Set(['Tabela', 'Barras', 'Comparacao', 'Cronologia', 'Calendario', 'Galeria', 'Trailer', 'Elenco', 'Secao', 'Abas', 'Acordeao', 'Carrossel', 'Passos', 'Mapa', 'Quiz', 'Variacao', 'Proporcao']);
const MAX_VISUAIS_SEGUIDOS = 2;

const ehTexto = (b: Bloco) => b.tipo === 'texto' || b.tipo === 'lista' || b.tipo === 'subtitulo';
const ehResumo = (b: Bloco) => b.tipo === 'a2ui' && b.bloco?.component === 'Destaques';
const largura = (b: Bloco): 'largo' | 'compacto' | 'resumo' => {
  if (ehResumo(b)) return 'resumo';
  return LARGOS.has(b.bloco?.component) ? 'largo' : 'compacto';
};

// Junta texto corrido e agrupa visuais consecutivos.
function corridas(blocos: Bloco[]) {
  const out: { texto?: Bloco[]; visuais?: Bloco[]; outro?: Bloco }[] = [];
  for (const b of blocos) {
    const ult = out[out.length - 1];
    if (ehTexto(b)) ult?.texto ? ult.texto.push(b) : out.push({ texto: [b] });
    else if (b.tipo === 'a2ui') ult?.visuais ? ult.visuais.push(b) : out.push({ visuais: [b] });
    else out.push({ outro: b });
  }
  return out;
}

// Visuais seguidos: corta o excesso e põe compactos em pares.
function visuais(vs: Bloco[]): Item[] {
  const items: Item[] = [];
  let par: Bloco[] = [];
  const fecha = () => {
    if (par.length === 2) items.push({ tipo: 'grupo', blocos: par.map((b) => b.bloco) });
    else if (par.length === 1) items.push({ tipo: 'visual', bloco: par[0].bloco, largura: 'compacto' });
    par = [];
  };
  for (const b of vs.slice(0, MAX_VISUAIS_SEGUIDOS)) {
    const l = largura(b);
    if (l !== 'compacto') { fecha(); items.push({ tipo: 'visual', bloco: b.bloco, largura: l }); continue; }
    par.push(b);
    if (par.length === 2) fecha();
  }
  fecha();
  return items;
}

// Abertura: lede separado e mídia logo depois dele.
function lede(texto: Bloco[]): Item[] {
  const [primeiro, ...resto] = texto;
  return [{ tipo: 'texto', blocos: [primeiro], lede: true }, ...(resto.length ? [{ tipo: 'texto' as const, blocos: resto }] : [])];
}

export function layoutSecao(secao: { papel: string; blocos: Bloco[] }, primeira = false): Item[] {
  return corridas(secao.blocos).flatMap((c, i): Item[] => {
    if (c.texto) return primeira && i === 0 && c.texto[0].tipo === 'texto' ? lede(c.texto) : [{ tipo: 'texto', blocos: c.texto }];
    if (c.visuais) return visuais(c.visuais);
    return [{ tipo: 'outro', bloco: c.outro! }];
  });
}

// O resumo (Destaques) é a primeira coisa depois do lede, venha de qual seção vier.
export function resumoNoTopo<S extends { blocos: Bloco[] }>(secoes: S[]): S[] {
  const resumos = secoes.flatMap((s) => s.blocos.filter(ehResumo));
  if (!resumos.length || !secoes.length) return secoes;
  const out = secoes.map((s) => ({ ...s, blocos: s.blocos.filter((b) => !ehResumo(b)) }));
  const primeira = out[0].blocos;
  const pos = primeira[0]?.tipo === 'texto' ? 1 : 0;
  out[0] = { ...out[0], blocos: [...primeira.slice(0, pos), resumos[0], ...primeira.slice(pos)] };
  return out.filter((s, i) => i === 0 || s.blocos.length);
}

// Classe do layout da matéria pela intenção (ritmo geral; sem template por nicho).
export const layoutClasse = (intencao: string) =>
  ['comparacao', 'analise', 'lista'].includes(intencao) ? 'materia-layout-denso' : 'materia-layout-narrativo';
