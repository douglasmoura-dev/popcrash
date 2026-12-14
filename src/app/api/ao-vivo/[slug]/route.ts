import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { splitContent } from '../../../../../scripts/a2ui.mjs';
import { leaves } from '../../../../../scripts/a2ui-catalog.mjs';

// #206 LiveBlog: entradas do bloco AoVivo da matéria publicada, revalidadas como no SSR (splitContent).
// Sem IA e sem escrita: só lê o que o worker gravou. Cache na CDN (30 s + 30 s servindo o antigo enquanto renova),
// então milhares de leitores com a página aberta viram no máximo uma consulta ao banco a cada 30 s por matéria.
const SLUG = /^[a-z0-9-]{1,200}$/;
const CACHE = { 'cache-control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=30' };

export async function GET(_req: Request, { params }: { params: { slug: string } }) {
  if (!SLUG.test(params.slug)) return NextResponse.json({ error: 'slug' }, { status: 400 });
  const [post] = await db`SELECT content FROM posts WHERE slug = ${params.slug} AND status = 'published'`;
  const b = post ? leaves(splitContent(post.content).blocks).find((x: Record<string, any>) => x.component === 'AoVivo') : null;
  if (!b) return NextResponse.json({ error: 'sem cobertura ao vivo' }, { status: 404, headers: CACHE });
  return NextResponse.json({ status: b.status, atualizado: b.atualizado ?? null, entradas: b.entradas }, { headers: CACHE });
}
