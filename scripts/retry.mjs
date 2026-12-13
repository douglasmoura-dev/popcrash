// Repete chamadas à NVIDIA quando o servidor devolve limite de requisições (429) ou erro temporário (5xx).
// Espera cresce a cada tentativa (5s, 10s, 20s...) e respeita Retry-After quando vem.
export const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);
const TRIES = Number(process.env.NVIDIA_RETRIES || 4);
const BASE_MS = Number(process.env.NVIDIA_RETRY_MS || 5000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function retryDelay(attempt, retryAfter, base = BASE_MS) {
  const header = Number(retryAfter);
  if (Number.isFinite(header) && header > 0) return Math.min(header * 1000, 60_000);
  return Math.min(base * 2 ** attempt, 60_000);
}

// doFetch: () => Promise<Response>. Devolve a última resposta (ok ou não) para o chamador tratar o erro.
export async function fetchWithRetry(doFetch, { tries = TRIES, base = BASE_MS, wait = sleep } = {}) {
  let res;
  for (let attempt = 0; attempt < tries; attempt++) {
    res = await doFetch();
    if (!RETRY_STATUS.has(res.status) || attempt === tries - 1) return res;
    await res.body?.cancel().catch(() => {});
    await wait(retryDelay(attempt, res.headers.get('retry-after'), base));
  }
  return res;
}

export const isRateLimit = (e) => /\b429\b/.test(String(e?.message || e));
