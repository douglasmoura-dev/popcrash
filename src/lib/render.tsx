import { createElement, type ReactNode } from 'react';
import Link from 'next/link';
import { cleanHtml } from '@/lib/html';
import { linkTerms, type TermLink } from '@/lib/tags';

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };
const decode = (s: string) =>
  s.replace(/&(#\d+|#x[0-9a-f]+|[a-z0-9]+);/gi, (m, e: string) => {
    if (ENTITIES[e]) return ENTITIES[e];
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return m;
  });

type Node = { tag: string; href?: string; children: (Node | string)[] };

// Converte o HTML (já limpo: só tags simples e sem atributos) em elementos React, sem injetar HTML cru.
// used: termos já ligados (compartilhado entre trechos da mesma matéria, para ligar só a 1ª menção).
export function renderContent(html: string, links: TermLink[] = [], used: Set<string> = new Set()): ReactNode[] {
  const root: Node = { tag: 'root', children: [] };
  const stack: Node[] = [root];
  for (const [, text, close, tag, attrs] of cleanHtml(html).matchAll(/([^<]+)|<(\/?)([a-z0-9]+)((?:\s+[a-z-]+="[^"]*")*)\s*\/?>/gi)) {
    const top = stack[stack.length - 1];
    if (text) top.children.push(decode(text));
    else if (tag === 'br') top.children.push({ tag: 'br', children: [] });
    else if (close) {
      const i = stack.map((n) => n.tag).lastIndexOf(tag);
      if (i > 0) stack.length = i;
    } else {
      const node: Node = { tag, children: [] };
      // cleanHtml só deixa href de /posts/<slug> ou https; aqui só lê o valor.
      if (tag === 'a') node.href = decode(attrs?.match(/href="([^"]*)"/)?.[1] ?? '');
      top.children.push(node);
      stack.push(node);
    }
  }
  // Texto vira filho de createElement: o React escapa ao renderizar (nenhum HTML cru é injetado).
  // Liga a primeira menção de cada pessoa/empresa/obra à página do tema (fora de títulos).
  const linkText = (text: string, key: number): ReactNode =>
    linkTerms(text, links, used).map((p, i) =>
      typeof p === 'string' ? p : createElement(Link, { key: `${key}-${i}`, href: p.href, className: 'tema-link' }, p.text),
    );
  const toReact = (n: Node | string, key: number, inTitle = false): ReactNode => {
    if (typeof n === 'string') return links.length && !inTitle ? linkText(n, key) : n;
    const title = inTitle || n.tag === 'h2' || n.tag === 'h3';
    if (n.tag === 'a') {
      // Texto de link não ganha outro link de tema dentro dele.
      const kids = n.children.map((c, i) => toReact(c, i, true));
      if (n.href?.startsWith('/posts/')) return createElement(Link, { key, href: n.href, className: 'materia-link' }, ...kids);
      if (n.href?.startsWith('https://')) return createElement('a', { key, href: n.href, target: '_blank', rel: 'noopener noreferrer nofollow' }, ...kids);
      return createElement('span', { key }, ...kids);
    }
    return createElement(n.tag, { key }, ...(n.tag === 'br' ? [] : n.children.map((c, i) => toReact(c, i, title))));
  };
  return root.children.map((n, i) => toReact(n, i));
}
