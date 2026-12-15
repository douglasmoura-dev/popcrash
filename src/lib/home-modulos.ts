import { unstable_cache } from 'next/cache';
import { db } from '@/lib/db';
import { NICHES } from '@/components/niches';
import { modulosHome, type ModulosHome, type RadarPost } from '@/lib/home-radar';

// Leitura dos módulos da home (#268): uma query com o conteúdo das matérias publicadas nos últimos 30 dias
// (até 150), processada pelo código e guardada em cache por 10 min (tag home-modulos; o /admin invalida ao publicar).
// Assim a visita não roda IA nem lê o conteúdo de 150 matérias: só serve o resultado pronto.
export const HOME_MODULOS_TAG = 'home-modulos';

async function calcula(): Promise<ModulosHome> {
  const rows = await db`
    SELECT id, title, slug, niche, tags, excerpt, cover_url, created_at, content
    FROM posts
    WHERE status = 'published' AND created_at > now() - interval '30 days'
    ORDER BY created_at DESC
    LIMIT 150
  `;
  const posts: RadarPost[] = rows.map((r) => ({
    id: Number(r.id),
    title: String(r.title ?? ''),
    slug: String(r.slug ?? ''),
    niche: typeof r.niche === 'string' ? r.niche : null,
    tags: Array.isArray(r.tags) ? r.tags.map(String) : [],
    excerpt: typeof r.excerpt === 'string' ? r.excerpt : null,
    cover_url: typeof r.cover_url === 'string' ? r.cover_url : null,
    created_at: r.created_at as string | Date,
    content: typeof r.content === 'string' ? r.content : null,
  }));
  return modulosHome(posts, NICHES.map((n) => n.key));
}

const vazio: ModulosHome = { resumo: [], radar: [], agenda: [], enquete: null, metodologia: '' };

const cache = unstable_cache(calcula, ['home-modulos-v1'], { revalidate: 600, tags: [HOME_MODULOS_TAG] });

// Falha no banco não derruba a home: os módulos somem e o resto da página segue.
export async function modulosHomeCache(): Promise<ModulosHome> {
  try {
    return await cache();
  } catch (e) {
    console.error('[home-modulos]', e);
    return vazio;
  }
}
