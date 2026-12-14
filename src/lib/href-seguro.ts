// Link seguro para as primitivas do DS (#200): só http(s) ou caminho relativo do site.
// Qualquer outro esquema (javascript:, data:) ou URL sem protocolo (//host) vira undefined.
export const hrefSeguro = (u?: string): string | undefined =>
  typeof u === 'string' && /^(https?:\/\/|\/(?!\/))/i.test(u.trim()) ? u.trim() : undefined;
