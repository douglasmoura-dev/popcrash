// Valor numérico de um item de Ranking ("82,9 milhões" -> 82900000), para a barra proporcional do bloco.
const ESCALA: Record<string, number> = { mil: 1e3, milhao: 1e6, milhoes: 1e6, bilhao: 1e9, bilhoes: 1e9, trilhao: 1e12, trilhoes: 1e12 };
export function valorRanking(v: unknown): number | null {
  const m = String(v ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?\s*(milhoes|milhao|bilhoes|bilhao|trilhoes|trilhao|mil)?/);
  if (!m) return null;
  return Number(`${m[1].replace(/\./g, '')}.${m[2] || 0}`) * (m[3] ? ESCALA[m[3]] : 1);
}
