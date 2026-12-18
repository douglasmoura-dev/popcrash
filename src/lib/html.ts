import sanitizeHtml from 'sanitize-html';
import { LINK_HREF } from '../../scripts/padrao-editorial.mjs';

// Só tags de texto simples, sem atributos; a única exceção é <a href> para matéria interna (/posts/<slug>)
// ou https externo (fonte primária). Link com outro href perde a tag e fica só o texto.
// Usado antes de gravar e antes de renderizar.
export const cleanHtml = (html: string) =>
  sanitizeHtml(html || '', {
    allowedTags: ['p', 'h2', 'h3', 'ul', 'ol', 'li', 'strong', 'em', 'b', 'i', 'blockquote', 'br', 'a'],
    allowedAttributes: { a: ['href'] },
    allowedSchemes: ['https'],
    transformTags: {
      a: (_tag, attribs) => ({ tagName: 'a', attribs: LINK_HREF.test(attribs.href || '') ? { href: attribs.href } : {} as Record<string, string> }),
    },
  }).replace(/<a>([\s\S]*?)<\/a>/g, '$1');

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
