// Catálogo A2UI v2 do PopCrash (catalogId das superfícies gravadas): versão, limites, primitivos, intenções e props.
// Gerado do registro (scripts/a2ui-catalog.mjs); estático e cacheável.
import { catalogDocument } from '../../../../../scripts/a2ui-catalog.mjs';

export const dynamic = 'force-static';

export function GET() {
  return Response.json(catalogDocument(), { headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=86400' } });
}
