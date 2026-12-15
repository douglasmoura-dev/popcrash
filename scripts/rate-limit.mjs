// Limite simples por host para as chamadas externas do fill-news (RSS, lojas, TMDB, YouTube, LLM): no mínimo
// RATE_LIMIT_MS entre o início de duas chamadas ao mesmo host. Sequencial por host; hosts diferentes não esperam.
const PADRAO_MS = Number(process.env.RATE_LIMIT_MS) || 250;

export function limitaPorHost(fetchFn, intervaloMs = PADRAO_MS, agora = () => Date.now(), dorme = (ms) => new Promise((r) => setTimeout(r, ms))) {
  const proxima = new Map();
  return async function fetchLimitado(input, init) {
    let host = '';
    try { host = new URL(typeof input === 'string' ? input : input?.url || String(input)).host; } catch { /* URL inválida: o fetch reclama */ }
    if (host) {
      const t = agora();
      const vez = Math.max(t, proxima.get(host) || 0);
      proxima.set(host, vez + intervaloMs);
      if (vez > t) await dorme(vez - t);
    }
    return fetchFn(input, init);
  };
}
