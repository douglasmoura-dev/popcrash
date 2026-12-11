import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

// Serve as capas geradas por IA gravadas pelo scripts/news.mjs.
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  if (!/^\d{1,9}$/.test(params.id)) return new NextResponse(null, { status: 404 });
  const [cover] = await db`SELECT mime, data FROM covers WHERE id = ${Number(params.id)}`;
  if (!cover) return new NextResponse(null, { status: 404 });
  return new NextResponse(cover.data, {
    headers: { 'content-type': cover.mime, 'cache-control': 'public, max-age=31536000, immutable' },
  });
}
