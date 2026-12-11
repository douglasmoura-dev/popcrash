import { readFile } from 'node:fs/promises';
import path from 'node:path';

// Serve as capas geradas por IA guardadas no volume persistente (COVERS_DIR).
const COVERS_DIR = process.env.COVERS_DIR || '/app/data/covers';
const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

export async function GET(_req: Request, { params }: { params: { file: string } }) {
  const m = params.file.match(/^[a-f0-9-]{36}\.(png|jpg|webp)$/);
  if (!m) return new Response('Not found', { status: 404 });
  try {
    const data = await readFile(path.join(COVERS_DIR, params.file));
    return new Response(data, {
      headers: { 'Content-Type': TYPES[m[1]], 'Cache-Control': 'public, max-age=31536000, immutable' },
    });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}
