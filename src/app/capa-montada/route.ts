import { composeMontage, isSavedMontage, montageParts, montageUrl } from '@/lib/cover-montage';

export const maxDuration = 30;

// Imagem pública (capa de matéria publicada, sem login nem cookie): pode ficar no cache da CDN.
// Só gera a montagem que está salva em alguma matéria; o resto é 404.
const PUBLIC_IMAGE_CACHE = 'public, max-age=86400, s-maxage=31536000, immutable';

export async function GET(req: Request) {
  const urls = montageParts(new URL(req.url).searchParams);
  if (!urls || !(await isSavedMontage(montageUrl(urls)))) return new Response('Not found', { status: 404 });
  try {
    const body = await composeMontage(urls);
    return new Response(new Uint8Array(body), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': PUBLIC_IMAGE_CACHE } });
  } catch {
    return new Response('Bad gateway', { status: 502 });
  }
}
