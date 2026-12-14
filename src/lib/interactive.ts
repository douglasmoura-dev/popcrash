// Lógica pura das interações dos blocos A2UI (#53): ordenar e filtrar tabela, navegar na cronologia.
// O HTML do servidor já traz todo o conteúdo; isto só reorganiza o que está na tela depois da hidratação.

// Número no padrão brasileiro (1.400, 12,5, R$ 249,90). null quando a célula não é número.
export function cellNumber(raw: string): number | null {
  const s = String(raw).trim();
  // Letra colada no número é nome (PS5, 4K), não valor.
  if (!/^[^\d]{0,4}\d[\d.,\s]*[^\d]{0,6}$/.test(s) || /\p{L}\d|\d\p{L}/u.test(s)) return null;
  let t = s.replace(/[^\d.,]/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d+,\d+$/.test(t)) t = t.replace(',', '.');
  else t = t.replace(/,/g, '');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export type SortDir = 'asc' | 'desc';

// Ordena pelas células da coluna: números como número, texto em ordem alfabética pt-BR. Estável.
export function sortRows(rows: string[][], col: number, dir: SortDir): string[][] {
  const nums = rows.map((r) => cellNumber(r[col] ?? ''));
  const numeric = nums.every((n) => n !== null);
  const sign = dir === 'asc' ? 1 : -1;
  return rows
    .map((r, i) => ({ r, i, n: nums[i] }))
    .sort((a, b) => {
      const c = numeric ? (a.n as number) - (b.n as number) : String(a.r[col] ?? '').localeCompare(String(b.r[col] ?? ''), 'pt-BR', { numeric: true, sensitivity: 'base' });
      return c * sign || a.i - b.i;
    })
    .map((x) => x.r);
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Filtro de texto (sem acento, sem caixa) em qualquer célula da linha.
export function filterRows(rows: string[][], q: string): string[][] {
  const term = fold(q.trim());
  if (!term) return rows;
  return rows.filter((r) => r.some((c) => fold(String(c)).includes(term)));
}

// Próximo item da cronologia com teclado/botões, sem passar das pontas.
export function step(current: number, delta: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(Math.max(current + delta, 0), total - 1);
}

// Tabela só ganha filtro quando tem linhas suficientes para valer a pena.
export const FILTER_MIN_ROWS = 6;

// Quiz: acertos entre as perguntas respondidas (resposta = índice da opção, ou undefined se não respondeu).
export function quizScore(corretas: number[], respostas: (number | undefined)[]): { acertos: number; respondidas: number } {
  let acertos = 0;
  let respondidas = 0;
  corretas.forEach((c, i) => {
    if (respostas[i] === undefined) return;
    respondidas++;
    if (respostas[i] === c) acertos++;
  });
  return { acertos, respondidas };
}

// Recomendações (#89): opções de filtro (gênero e plataformas) e itens que passam no filtro escolhido.
export type Rec = { nome: string; motivo: string; genero?: string; duracao?: string; plataformas?: string[] };
export function recFilters(itens: Rec[]): string[] {
  const all = itens.flatMap((i) => [i.genero, ...(i.plataformas || [])]).filter((x): x is string => !!x);
  const seen = new Map<string, string>();
  for (const x of all) if (!seen.has(fold(x))) seen.set(fold(x), x);
  return [...seen.values()];
}
export function filterRecs(itens: Rec[], filtro: string): Rec[] {
  if (!filtro) return itens;
  const f = fold(filtro);
  return itens.filter((i) => fold(i.genero || '') === f || (i.plataformas || []).some((p) => fold(p) === f));
}

// Tier list (#90): escolha do leitor <-> trecho do #hash (ex.: "tl=SAB-C"). Só letras do conjunto; tamanho fixo.
export const TIERS = ['S', 'A', 'B', 'C', 'D'] as const;
export function encodeTiers(escolha: string[]): string {
  return escolha.map((t) => (TIERS.includes(t as any) ? t : '-')).join('');
}
export function decodeTiers(hash: string, n: number): string[] {
  const m = /(?:^#?|&)tl=([SABCD-]{1,12})(?:&|$)/.exec(hash || '');
  const raw = m ? m[1].slice(0, n).split('') : [];
  return Array.from({ length: n }, (_, i) => (raw[i] && raw[i] !== '-' ? raw[i] : ''));
}

// Busca em listas (#205, SearchableList): sem acento e sem caixa, em qualquer campo de texto do item.
export function buscaItens<T>(itens: T[], q: string, campos: (i: T) => (string | undefined)[]): T[] {
  const term = fold(q.trim());
  if (!term) return itens;
  return itens.filter((i) => campos(i).some((c) => !!c && fold(c).includes(term)));
}
// Lista ganha busca quando tem itens suficientes (mesmo corte da tabela).
export const BUSCA_MIN_ITENS = FILTER_MIN_ROWS;

// Árvore de decisão (#205). Formato validado em scripts/a2ui.mjs: opção aponta para pergunta posterior ou resultado.
export type DecOpcao = { rotulo: string; proxima?: string; resultado?: number };
export type DecPergunta = { id: string; texto: string; opcoes: DecOpcao[] };
export type DecResultado = { nome: string; motivo: string };
export type DecPasso = { pergunta: string; resposta: string };

// Regras transparentes: todos os caminhos (pergunta -> resposta) que levam a cada resultado.
// Limite de caminhos por resultado para o HTML não crescer (4 perguntas x 3 opções no pior caso).
export function decisaoCaminhos(perguntas: DecPergunta[], total: number, max = 4): DecPasso[][][] {
  const out: DecPasso[][][] = Array.from({ length: total }, () => []);
  const porId = new Map(perguntas.map((p) => [p.id, p]));
  const anda = (p: DecPergunta | undefined, trilha: DecPasso[], prof: number) => {
    if (!p || prof > perguntas.length) return;
    for (const o of p.opcoes) {
      const t = [...trilha, { pergunta: p.texto, resposta: o.rotulo }];
      if (o.resultado !== undefined) { if (out[o.resultado] && out[o.resultado].length < max) out[o.resultado].push(t); }
      else anda(porId.get(o.proxima ?? ''), t, prof + 1);
    }
  };
  anda(perguntas[0], [], 0);
  return out;
}

// Um passo do leitor na árvore: devolve a próxima pergunta (id) ou o resultado (índice).
export function decisaoPasso(perguntas: DecPergunta[], id: string, opcao: number): { proxima?: string; resultado?: number } | null {
  const o = perguntas.find((p) => p.id === id)?.opcoes[opcao];
  if (!o) return null;
  return o.resultado !== undefined ? { resultado: o.resultado } : perguntas.some((p) => p.id === o.proxima) ? { proxima: o.proxima } : null;
}
