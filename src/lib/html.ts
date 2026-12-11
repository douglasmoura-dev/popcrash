import sanitizeHtml from 'sanitize-html';

// Só tags de texto simples, sem nenhum atributo. Usado antes de gravar e antes de renderizar.
export const cleanHtml = (html: string) =>
  sanitizeHtml(html || '', {
    allowedTags: ['p', 'h2', 'h3', 'ul', 'ol', 'li', 'strong', 'em', 'b', 'i', 'blockquote', 'br'],
    allowedAttributes: {},
  });

// Aceita só http(s) absoluto ou caminho local de capa; o resto vira null (bloqueia javascript: etc.).
export function safeUrl(url: unknown): string | null {
  if (typeof url !== 'string' || !url) return null;
  if (/^\/covers\/[a-f0-9-]{36}\.(png|jpg|webp)$/.test(url)) return url;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}
