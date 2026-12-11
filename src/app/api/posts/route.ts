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

export async function POST(req: NextRequest) {
  // Fecha por padrão: sem API_TOKEN configurado, ninguém escreve.
  const token = process.env.API_TOKEN;
  if (!token) {
    return NextResponse.json({ error: 'API_TOKEN não configurado' }, { status: 503 });
  }
  if (req.headers.get('authorization') !== `Bearer ${token}`) {
    return NextResponse.json({ error: 'não autorizado' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { title, content, excerpt, cover_url, cover_credit, cover_license, cover_source_url, niche, tags, meta_description, source_url, source_article_id } = body;

    if (typeof title !== 'string' || typeof content !== 'string' || !title || !content) {
      return NextResponse.json({ error: 'title e content são obrigatórios' }, { status: 400 });
    }

    // Gera slug único
    const base = slugify(title, { lower: true, strict: true, locale: 'pt' }).slice(0, 90) || 'noticia';
    const [{ count }] = await db`SELECT COUNT(*)::int AS count FROM posts WHERE slug = ${base} OR slug LIKE ${base + '-%'}`;
    const slug = count > 0 ? `${base}-${count}` : base;
    const tagList = Array.isArray(tags) ? tags.slice(0, 10).map(String) : [];

    const [post] = await db`
      INSERT INTO posts (title, slug, content, excerpt, cover_url, cover_credit, cover_license, cover_source_url, niche, tags, meta_description, source_url, source_article_id)
      VALUES (
        ${title},
        ${slug},
        ${cleanHtml(content)},
        ${excerpt ?? null},
        ${safeUrl(cover_url)},
        ${cover_credit ?? null},
        ${cover_license ?? null},
        ${safeUrl(cover_source_url)},
        ${niche ?? null},
        ${db.array(tagList)},
        ${meta_description ?? null},
        ${safeUrl(source_url)},
        ${source_article_id ?? null}
      )
      RETURNING *
    `;

    return NextResponse.json(post, { status: 201 });
  } catch (e: unknown) {
    console.error('POST /api/posts', e);
    return NextResponse.json({ error: 'erro ao salvar o post' }, { status: 500 });
  }
}