// Destaque da comparação de tempo: quanto menos tempo o mais rápido levou contra o 2º ("97,6% menos tempo").
export function menosTempo(itens: { rotulo: string; valor: number }[]) {
  const [a, b] = [...itens].sort((x, y) => x.valor - y.valor);
  if (!a || !b || !(b.valor > a.valor) || a.valor < 0) return null;
  const pct = (1 - a.valor / b.valor) * 100;
  return { mais: a.rotulo, que: b.rotulo, a: a.valor, b: b.valor, pct: pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) };
}
