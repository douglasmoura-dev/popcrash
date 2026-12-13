// Limite por chave (IP) em janela fixa, na memória da instância. Barra rajadas de uma origem sem depender
// de serviço externo; cada instância conta separado, então o teto real é por instância.
export type Limiter = { hit: (key: string, now?: number) => boolean };

export function createLimiter(max: number, windowMs: number, maxKeys = 5000): Limiter {
  const hits = new Map<string, { count: number; reset: number }>();
  return {
    hit(key, now = Date.now()) {
      const cur = hits.get(key);
      if (!cur || cur.reset <= now) {
        if (hits.size >= maxKeys) {
          for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
          if (hits.size >= maxKeys) hits.delete(hits.keys().next().value as string);
        }
        hits.set(key, { count: 1, reset: now + windowMs });
        return true;
      }
      cur.count += 1;
      return cur.count <= max;
    },
  };
}
