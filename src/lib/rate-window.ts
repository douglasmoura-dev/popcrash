// Limite por janela, POR INSTÂNCIA: complemento de melhor esforço (no serverless cada instância conta a sua parte).
// A proteção principal das ações do editor é o globalSlot em admin/actions.ts (trava do Postgres, vale para todas).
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
