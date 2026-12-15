import { unstable_cache } from 'next/cache';
import { db } from '@/lib/db';
import { safeUrl } from '@/lib/html';
import { splitContent } from '../../scripts/a2ui.mjs';
import { buildHub, type HubModulo } from '@/lib/category-hub';

// Lê só a superfície A2UI (o marcador no começo do content), não o HTML inteiro, das 60 matérias mais novas do nicho.
// Resultado em cache por 10 min (tag "hubs", limpa quando o /admin publica): a visita não decodifica nada nem chama IA.
export const HUB_TAG = 'hubs';
const MARCADOR = '^\\s*<!--a2ui:([A-Za-z0-9_-]+)-->';

async function carrega(niche: string): Promise<HubModulo[]> {
  const rows = await db`
    SELECT id, title, slug, created_at, cover_url,
      substring(content from ${MARCADOR}) AS surface
    FROM posts
    WHERE status = 'published' AND niche = ${niche}
    ORDER BY created_at DESC LIMIT 60
  `;
  const posts = rows
    .filter((r) => r.surface)
    .map((r) => ({
      id: Number(r.id),
      title: String(r.title ?? ''),
      slug: String(r.slug ?? ''),
      created_at: r.created_at as string | Date,
      cover_url: safeUrl(r.cover_url) ?? null,
      blocks: splitContent(`<!--a2ui:${r.surface}-->`).blocks,
    }));
  return buildHub(niche, posts);
}

export const hubDoNicho = unstable_cache(carrega, ['category-hub-v1'], { revalidate: 600, tags: [HUB_TAG] });
