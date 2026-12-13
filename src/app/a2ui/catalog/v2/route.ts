// Catálogo A2UI v2 do PopCrash (catalogId das superfícies gravadas): versão, limites, primitivos, intenções e props.
// Gerado do registro (scripts/a2ui-catalog.mjs) no build; público, sem dado de sessão.
import { catalogDocument } from '../../../../../scripts/a2ui-catalog.mjs';

export const dynamic = 'force-static';

export function GET() {
  // Página pública e estática (force-static): o cache fica com a Vercel, sem header manual.
  return Response.json(catalogDocument());
}
