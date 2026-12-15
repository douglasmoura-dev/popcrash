import { timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { SITE_URL } from '@/lib/seo';
import { digestHtml, newsletterEnv, sendDigest } from '@/lib/newsletter';

export const dynamic = 'force-dynamic';

// Chamado pelo Cron da Vercel (vercel.json), que manda Authorization: Bearer $CRON_SECRET.
function authorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32) return false;
  const want = Buffer.from(`Bearer ${secret}`);
  const got = Buffer.from(req.headers.get('authorization') ?? '');
  return want.length === got.length && timingSafeEqual(want, got);
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const env = newsletterEnv();
  if (!env) return NextResponse.json({ sent: false, reason: 'newsletter não configurada' });

  // Consulta fixa, sem nenhuma entrada do usuário.
  const rows = await db`
    SELECT title, slug, excerpt, cover_url FROM posts
    WHERE status = 'published' AND created_at > now() - interval '7 days'
    ORDER BY created_at DESC LIMIT 10
  `;
  if (rows.length === 0) return NextResponse.json({ sent: false, reason: 'sem matérias na semana' });

  const posts = rows.map((r) => ({
    title: String(r.title),
    slug: String(r.slug),
    excerpt: typeof r.excerpt === 'string' ? r.excerpt : null,
    cover_url: typeof r.cover_url === 'string' ? r.cover_url : null,
  }));
  const date = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });
  try {
    await sendDigest(env, `PopCrash: o melhor da semana (${date})`, digestHtml(posts, SITE_URL));
  } catch (err) {
    console.error('newsletter: falha ao enviar o resumo', (err as Error).message);
    return NextResponse.json({ sent: false, reason: 'falha no Resend' }, { status: 502 });
  }
  return NextResponse.json({ sent: true, posts: posts.length });
}
