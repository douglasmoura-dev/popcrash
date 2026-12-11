import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import slugify from 'slugify';
import { cleanHtml, safeUrl } from '@/lib/html';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const niche = searchParams.get('niche');
  const page = Math.max(1, parseInt(searchParams.get('page') || '1') || 1);
  const limit = Math.min(50, Math.max(1, parseInt(searchParams.get('limit') || '20') || 20));
  const offset = (page - 1) * limit;

  const posts = niche
    ? await db`
        SELECT id, title, slug, excerpt, cover_url, niche, tags, created_at
        FROM posts
        WHERE status = 'published' AND niche = ${niche}
        ORDER BY created_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `
    : await db`
        SELECT id, title, slug, excerpt, cover_url, niche, tags, created_at
        FROM posts
        WHERE status = 'published'
        ORDER BY created_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `;

  return NextResponse.json(posts);
}

// Limite simples em memória (um container): 30 escritas por minuto por IP.
const WINDOW_MS = 60_000;
const MAX_WRITES = 30;
const hits = new Map<string, number[]>();
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 10_000) hits.clear();
  return recent.length > MAX_WRITES;
}

const str = (v: unknown, max: number) => (typeof v === 'string' && v ? v.slice(0, max) : null);

// Valida o corpo e devolve os valores prontos para gravar, ou null se faltar title/content.
function parsePost(body: Record<string, unknown>) {
  const title = str(body.title, 200);
  const content = str(body.content, 50_000);
  if (!title || !content) return null;
  return {
    title,
    content: cleanHtml(content),
    excerpt: str(body.excerpt, 300),
    cover_url: safeUrl(body.cover_url),
    cover_credit: str(body.cover_credit, 200),
    cover_license: str(body.cover_license, 100),
    cover_source_url: safeUrl(body.cover_source_url),
    niche: str(body.niche, 50),
    tags: Array.isArray(body.tags) ? body.tags.slice(0, 10).map((t) => String(t).slice(0, 40)) : [],
    meta_description: str(body.meta_description, 160),
    source_url: safeUrl(body.source_url),
    source_article_id: str(body.source_article_id, 500),
  };
}

async function uniqueSlug(title: string) {
  const base = slugify(title, { lower: true, strict: true, locale: 'pt' }).slice(0, 90) || 'noticia';
  const [{ count }] = await db.unsafe(
    'SELECT COUNT(*)::int AS count FROM posts WHERE slug = $1 OR slug LIKE $2',
    [base, `${base}-%`],
  );
  return count > 0 ? `${base}-${count}` : base;
}

export async function POST(req: NextRequest) {
  // Fecha por padrão: sem API_TOKEN configurado, ninguém escreve.
  const token = process.env.API_TOKEN;
  if (!token || req.headers.get('authorization') !== `Bearer ${token}`) {
    return NextResponse.json({ error: 'não autorizado' }, { status: 401 });
  }
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
  if (rateLimited(ip)) {
    return NextResponse.json({ error: 'muitas requisições' }, { status: 429 });
  }

  try {
    const p = parsePost(await req.json());
    if (!p) {
      return NextResponse.json({ error: 'title e content são obrigatórios' }, { status: 400 });
    }
    const slug = await uniqueSlug(p.title);
    const [post] = await db`
      INSERT INTO posts (title, slug, content, excerpt, cover_url, cover_credit, cover_license, cover_source_url,
                         niche, tags, meta_description, source_url, source_article_id)
      VALUES (${p.title}, ${slug}, ${p.content}, ${p.excerpt}, ${p.cover_url}, ${p.cover_credit}, ${p.cover_license},
              ${p.cover_source_url}, ${p.niche}, ${db.array(p.tags)}, ${p.meta_description}, ${p.source_url},
              ${p.source_article_id})
      RETURNING *
    `;
    return NextResponse.json(post, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'erro ao salvar o post' }, { status: 500 });
  }
}
