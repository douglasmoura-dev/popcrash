import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

// Cache na CDN da Vercel: 60 s fresco e até 5 min servindo a versão antiga enquanto revalida.
// Só dado publicado e público; a maioria das leituras nem chega ao banco.
const CACHE = { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' };

export async function GET(_req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const [post] = await db`
    SELECT * FROM posts
    WHERE slug = ${params.slug} AND status = 'published'
  `;

  if (!post) {
    return NextResponse.json({ error: 'Post não encontrado' }, { status: 404 });
  }

  return NextResponse.json(post, { headers: CACHE });
}