import { composeMontage, isSavedMontage, montageParts, montageUrl } from '@/lib/cover-montage';

export const maxDuration = 30;

// Capa pública de matéria (sem login nem cookie). O cache da CDN fica no vercel.json (headers de /capa-montada).
// Só gera a montagem salva em alguma matéria; qualquer variação da URL é redirecionada para a forma canônica,
// para cada capa ser gerada uma vez só e o resto vir do cache.
export async function GET(req: Request) {
  const asked = new URL(req.url);
  const urls = montageParts(asked.searchParams);
  if (!urls) return new Response('Not found', { status: 404 });
  const canonical = montageUrl(urls);
  if (!(await isSavedMontage(canonical))) return new Response('Not found', { status: 404 });
  const canonicalSearch = new URL(canonical).search;
  if (asked.search !== canonicalSearch) return Response.redirect(new URL(`${asked.pathname}${canonicalSearch}`, asked), 308);
  try {
    const body = await composeMontage(urls);
    return new Response(new Uint8Array(body), { headers: { 'Content-Type': 'image/jpeg' } });
  } catch {
    return new Response('Bad gateway', { status: 502 });
  }
}
