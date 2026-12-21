import { unstable_cache } from 'next/cache';
import { lancamentosExternos, type ItemLancamento } from '@/lib/lancamentos';

// Resultado das fontes externas guardado por 6 h (a AniList é POST, que o cache do fetch não guarda).
// A home é dinâmica: sem isso cada visita chamaria TMDB, lojas e AniList.
const cache = unstable_cache((hoje: string) => lancamentosExternos(hoje), ['lancamentos-externos-v2'], { revalidate: 6 * 3600 });

export async function lancamentosExternosCache(hoje: string): Promise<ItemLancamento[][]> {
  try {
    return await cache(hoje);
  } catch (e) {
    console.error('[lancamentos]', e);
    return [];
  }
}
