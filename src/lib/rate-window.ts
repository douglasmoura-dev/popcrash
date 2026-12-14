// Limite simples por janela (por instância): N chamadas por minuto para cada ação cara do backoffice.
export function rateWindow(limit: number, windowMs = 60_000, now: () => number = Date.now) {
  let hits: number[] = [];
  return function take(): boolean {
    const t = now();
    hits = hits.filter((h) => t - h < windowMs);
    if (hits.length >= limit) return false;
    hits.push(t);
    return true;
  };
}
