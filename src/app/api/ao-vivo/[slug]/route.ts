import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { splitContent } from '../../../../../scripts/a2ui.mjs';
import { leaves } from '../../../../../scripts/a2ui-catalog.mjs';

// #206 LiveBlog: entradas do bloco AoVivo da matéria publicada, revalidadas como no SSR (splitContent).
// Sem IA e sem escrita: só lê o que o worker gravou. Cache na CDN (30 s + 30 s servindo o antigo enquanto renova),
// então milhares de leitores com a página aberta viram no máximo uma consulta ao banco a cada 30 s por matéria.
// Resposta pública (sem login nem cookie): o mesmo conteúdo da matéria publicada, por isso pode ficar na CDN.
// Consulta parametrizada ($1, $2): o slug nunca entra no texto do SQL.
const SLUG = /^[a-z0-9-]{1,200}$/;
// Cache por ISR do Next (30 s por matéria): o Next revalida em segundo plano uma vez por janela e serve a versão em cache
// aos demais pedidos (stale-while-revalidate). Limite por IP no middleware (20/min), como em /api/posts.
export const dynamic = 'force-static';
export const revalidate = 30;

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG.test(slug)) return NextResponse.json({ error: 'slug' }, { status: 400 });
  const [post] = await db.unsafe('SELECT content FROM posts WHERE slug = $1 AND status = $2', [slug, 'published']);
  const b = post ? leaves(splitContent(post.content).blocks).find((x: { component?: string }) => x.component === 'AoVivo') as { status: string; atualizado?: string; entradas: { hora?: string; texto: string; em?: string }[] } | undefined : null;
  if (!b) return NextResponse.json({ error: 'sem cobertura ao vivo' }, { status: 404 });
  return NextResponse.json({ status: b.status, atualizado: b.atualizado ?? null, entradas: b.entradas });
}
