// Matérias completas dos casos do eval A2UI (#199): mesmo caminho do fill-news (plano visual, validação contra a fonte,
// imagens resolvidas por fixture no lugar da biblioteca visual) e content gravado com a superfície. Usado pela página
// /a2ui/fixtures/[id] (A2UI_FIXTURES=1) e pelos screenshots (a2ui-midia-shots.mjs).
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildSurface, aplicarImagens, withSurface } from '../a2ui.mjs';
import { planned, fixture } from './a2ui-eval.mjs';
import { editContent } from '../editorial.mjs';

export async function casos() {
  // Caminho a partir da raiz do repositório (o Next empacota o módulo e import.meta.url deixa de ser file:).
  return JSON.parse(await readFile(join(process.cwd(), 'scripts/evals/a2ui-cases.json'), 'utf8'));
}
export async function materiaDoCaso(id) {
  const c = (await casos()).find((x) => x.id === id);
  if (!c) return null;
  const built = buildSurface([...(c.codigo || []), ...planned(c)], c.source);
  const surface = built ? aplicarImagens(built, fixture(c)) : null;
  const texto = c.conteudo || c.source.split(/(?<=[.!?])\s+/).map((f) => `<p>${f}</p>`).join('');
  let content = withSurface(texto, surface);
  // Coordenadas dos pontos como o editor gravaria no /admin (a IA nunca escreve posição).
  if (c.admin?.pontos) content = editContent(content, { type: 'pontos', index: c.admin.indice ?? 0, value: JSON.stringify(c.admin.pontos) });
  return { id: c.id, nicho: c.nicho, titulo: c.titulo || c.id, content };
}
