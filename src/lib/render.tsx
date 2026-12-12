import { createElement, type ReactNode } from 'react';
import { cleanHtml } from '@/lib/html';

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

type Node = { tag: string; children: (Node | string)[] };

// Converte o HTML (já limpo: só tags simples e sem atributos) em elementos React, sem injetar HTML cru.
export function renderContent(html: string): ReactNode[] {
  const root: Node = { tag: 'root', children: [] };
  const stack: Node[] = [root];
  for (const [, text, close, tag] of cleanHtml(html).matchAll(/([^<]+)|<(\/?)([a-z0-9]+)\s*\/?>/gi)) {
    const top = stack[stack.length - 1];
    if (text) top.children.push(decode(text));
    else if (tag === 'br') top.children.push({ tag: 'br', children: [] });
    else if (close) {
      const i = stack.map((n) => n.tag).lastIndexOf(tag);
      if (i > 0) stack.length = i;
    } else {
      const node: Node = { tag, children: [] };
      top.children.push(node);
      stack.push(node);
    }
  }
  const toReact = (n: Node | string, key: number): ReactNode =>
    typeof n === 'string' ? n : createElement(n.tag, { key }, ...(n.tag === 'br' ? [] : n.children.map(toReact)));
  return root.children.map(toReact);
}
