import { db } from '@/lib/db';
import { TAG_FROM, TAG_TO } from '@/lib/tags';


// Matérias publicadas que têm a tag (comparando pelo slug). Com content e crédito da capa: a central da entidade
// (/tema/<slug>) monta ficha, trailers e notas a partir dos blocos A2UI dessas matérias.
export async function postsByTag(slug: string, limit = 60) {
  const rows = await db`
    -- * porque cover_credit/cover_license/cover_source_url podem não existir no banco (fill-news grava só o que há).
    SELECT *
    FROM posts
    WHERE status = 'published' AND EXISTS (
      SELECT 1 FROM unnest(tags) t
      WHERE trim(both '-' from regexp_replace(lower(translate(t, ${TAG_FROM}, ${TAG_TO})), '[^a-z0-9]+', '-', 'g')) = ${slug}
    )
    ORDER BY created_at DESC LIMIT ${limit}
  `;
  return rows;
}

// Quantas matérias publicadas existem para cada slug pedido.
export async function tagCounts(slugs: string[]): Promise<Map<string, number>> {
  if (!slugs.length) return new Map();
  const rows = await db`
    SELECT s, count(DISTINCT p.id)::int AS n
    FROM posts p, unnest(p.tags) t,
      LATERAL (SELECT trim(both '-' from regexp_replace(lower(translate(t, ${TAG_FROM}, ${TAG_TO})), '[^a-z0-9]+', '-', 'g')) AS s) x
    WHERE p.status = 'published' AND s = ANY(${slugs})
    GROUP BY s
  `;
  return new Map(rows.map((r) => [String(r.s), Number(r.n)]));
}

