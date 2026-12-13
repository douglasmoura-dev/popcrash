// Renderer da matéria generativa (#96): decide no servidor entre documento editorial e legado.
// A decisão de publicar no formato generativo é tomada na geração (fill-news + gj-rollout); o site renderiza
// o que foi gravado. GJ_KILL=1 no site força o legado na hora (rollback sem redeploy do fill-news).
// GJ_KILL é env de servidor (Vercel), só é comparado com '1' e nunca vem do request nem é exposto ao cliente.
import { readDoc, docText } from '../../scripts/article-doc.mjs';

export type ArticleBody = { kind: 'documento'; doc: NonNullable<ReturnType<typeof readDoc>['doc']> } | { kind: 'legado' };

export function articleBody(content: string, env: Record<string, string | undefined> = process.env): ArticleBody {
  if (env.GJ_KILL === '1') return { kind: 'legado' };
  // readDoc só devolve documento que passou em validateDoc (kind/versão, tipos de bloco conhecidos, texto inline
  // limpo sem atributos, A2UI revalidado pelo catálogo); qualquer falha cai no legado, que segue o caminho de sempre.
  const { doc, origem } = readDoc(content);
  return origem === 'documento' && doc ? { kind: 'documento', doc } : { kind: 'legado' };
}

// Contagem de palavras do texto (documento ou HTML legado), para o NewsArticle.
export function wordCount(content: string) {
  const body = articleBody(content, {});
  const text = body.kind === 'documento' ? docText(body.doc) : String(content || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]*>/g, ' ');
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

// id estável para âncora/aria-labelledby da seção (sem acento, minúsculo).
export const sectionId = (titulo: string, i: number) =>
  `s${i + 1}-${titulo.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)}`;
