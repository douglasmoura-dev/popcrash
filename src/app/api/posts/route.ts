import { createHash, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import slugify from 'slugify';
import { cleanHtml, safeUrl } from '@/lib/html';

// Cache só na CDN da Vercel (o navegador não guarda): 60 s fresco e até 5 min servindo a versão antiga
// enquanto revalida. Só dado publicado e público, sem nada de sessão; a maioria das leituras nem chega ao banco.
const CACHE = { 'Vercel-CDN-Cache-Control': 'max-age=60, stale-while-revalidate=300' };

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

  return NextResponse.json(posts, { headers: CACHE });
}

// Limite global de escrita contado no próprio banco (vale para qualquer número de instâncias):
// no máximo 30 posts criados por minuto.
const MAX_WRITES_PER_MIN = 30;
async function rateLimited(): Promise<boolean> {
  const [{ count }] = await db.unsafe(
    "SELECT COUNT(*)::int AS count FROM posts WHERE created_at > now() - interval '1 minute'",
  );
  return count >= MAX_WRITES_PER_MIN;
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

// Slug único sem corrida: insere com ON CONFLICT (slug) DO NOTHING e, se outro request pegou o slug, tenta o próximo.
async function insertPost(p: NonNullable<ReturnType<typeof parsePost>>) {
  const base = slugify(p.title, { lower: true, strict: true, locale: 'pt' }).slice(0, 90) || 'noticia';
  const [{ count }] = await db.unsafe(
    'SELECT COUNT(*)::int AS count FROM posts WHERE slug = $1 OR slug LIKE $2',
    [base, `${base}-%`],
  );
  for (let n = count; n < count + 20; n++) {
    const slug = n === 0 ? base : `${base}-${n}`;
    const [post] = await db`
      INSERT INTO posts ${db({ ...p, slug })}
      ON CONFLICT (slug) DO NOTHING
      RETURNING *
    `;
    if (post) return post;
  }
  throw new Error('sem slug livre');
}

// Compara o token em tempo constante (hash antes, para os dois lados terem o mesmo tamanho).
const sha = (v: string) => createHash('sha256').update(v).digest();
const sameSecret = (got: string, want: string) => timingSafeEqual(sha(got), sha(want));

export async function POST(req: NextRequest) {
  // Fecha por padrão: sem API_TOKEN configurado, ninguém escreve.
  const token = process.env.API_TOKEN;
  if (!token || !sameSecret(req.headers.get('authorization') ?? '', `Bearer ${token}`)) {
    return NextResponse.json({ error: 'não autorizado' }, { status: 401 });
  }
  try {
    const p = parsePost(await req.json());
    if (!p) {
      return NextResponse.json({ error: 'title e content são obrigatórios' }, { status: 400 });
    }
    if (await rateLimited()) {
      return NextResponse.json({ error: 'muitas requisições' }, { status: 429 });
    }
    const post = await insertPost(p);
    return NextResponse.json(post, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'erro ao salvar o post' }, { status: 500 });
  }
}
