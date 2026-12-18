import { headers } from 'next/headers';
import { notFound, permanentRedirect, redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { legacyPostSlug, minHits, slugWords } from '@/lib/legacy-url';
import { createLimiter } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

// Abaixo disso o começo do slug é curto demais para dizer qual matéria é.
const MIN_PREFIX = 12;

// postgres.js: valores interpolados viram parâmetros ($1), não texto do SQL.
async function exato(slug: string) {
  const [p] = await db`
    SELECT slug FROM posts
    WHERE slug = ${slug} AND status = 'published'
    LIMIT 1
  `;
  return p?.slug as string | undefined;
}

// Blogger cortava o slug do título (/AAAA/MM/<começo-do-título>.html). SLUG (legacy-url.ts) só deixa
// [a-z0-9-], então não há % ou _ no padrão do LIKE.
async function prefixo(slug: string) {
  if (slug.length < MIN_PREFIX) return undefined;
  const [p] = await db`
    SELECT slug FROM posts
    WHERE slug LIKE ${slug + '%'} AND status = 'published'
    ORDER BY length(slug), created_at DESC
    LIMIT 1
  `;
  return p?.slug as string | undefined;
}

// A busca por palavras varre as matérias publicadas (poucas centenas): 20 por minuto por IP, na memória da
// instância, como os limites do middleware. Estourou, pula direto para a busca (que tem limite próprio).
const parecidoLimiter = createLimiter(20, 60_000);
const clientIp = async () => {
  const h = await headers();
  return h.get('x-real-ip') || h.get('x-forwarded-for')?.split(',')[0]?.trim() || 'anon';
};

// Slug antigo com outras palavras: a matéria publicada que tem mais palavras em comum.
async function parecido(words: string[]) {
  if (words.length < 2 || !parecidoLimiter.hit(await clientIp())) return undefined;
  const [p] = await db`
    SELECT slug, (
      SELECT count(*) FROM unnest(${words}::text[]) w
      WHERE ('-' || posts.slug || '-') LIKE ('%-' || w || '-%')
    )::int AS hits
    FROM posts
    WHERE status = 'published'
    ORDER BY hits DESC, created_at DESC
    LIMIT 1
  `;
  return p && p.hits >= minHits(words) ? (p.slug as string) : undefined;
}

// Formatos antigos (/<slug>, /AAAA/MM/DD/<slug>, /AAAA/MM/<slug>.html): 308 para /posts/<slug> quando acha
// a matéria; senão manda para a busca com as palavras do slug (nunca 404 para endereço antigo de matéria).
export default async function Legado(props: { params: Promise<{ legado: string[] }> }) {
  const { legado } = await props.params;
  const slug = legacyPostSlug(legado);
  if (!slug) notFound();
  const words = slugWords(slug);
  const achado = (await exato(slug)) ?? (await prefixo(slug)) ?? (await parecido(words));
  if (achado) permanentRedirect(`/posts/${encodeURIComponent(achado)}`);
  // Temporário (307): a busca não é o endereço novo da matéria, só o melhor caminho para o leitor.
  redirect(`/busca?q=${encodeURIComponent(words.join(' ') || slug.replace(/-/g, ' '))}`);
}
