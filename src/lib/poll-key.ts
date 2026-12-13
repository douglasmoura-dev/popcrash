// Chave estável de uma enquete (FNV-1a da pergunta): liga os votos à pergunta sem mudar o schema de posts.
export function pollKey(pergunta: string): string {
  let h = 0x811c9dc5;
  for (const ch of pergunta.normalize('NFC')) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

// Percentual inteiro de cada opção (soma pode dar 99/101 por arredondamento).
export function percentages(counts: number[]): number[] {
  const total = counts.reduce((a, b) => a + b, 0);
  return counts.map((c) => (total ? Math.round((c * 100) / total) : 0));
}
