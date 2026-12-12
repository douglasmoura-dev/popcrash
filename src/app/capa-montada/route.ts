import { db } from '@/lib/db';
import { composeMontage, montageParts, montageUrl } from '@/lib/cover-montage';

export const maxDuration = 30;

// Gera a capa montada (2 ou 3 fotos). Só responde se a montagem estiver salva em alguma matéria.
export async function GET(req: Request) {
  const urls = montageParts(new URL(req.url).searchParams);
  if (!urls) return new Response('Not found', { status: 404 });
  const canonical = montageUrl(urls);
  const [row] = await db.unsafe('SELECT 1 FROM posts WHERE cover_url = $1 LIMIT 1', [canonical]);
  if (!row) return new Response('Not found', { status: 404 });
  try {
    const body = await composeMontage(urls);
    return new Response(new Uint8Array(body), {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400, s-maxage=31536000, immutable' },
    });
  } catch (e) {
    console.warn(`[capa-montada] falhou: ${e instanceof Error ? e.message : e}`);
    return new Response('Bad gateway', { status: 502 });
  }
}
