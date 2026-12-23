import { NextResponse, type NextRequest } from 'next/server';
import { cronAutorizado } from '@/lib/cron-auth';
import { publicarReelDoDia } from '@/lib/instagram';

export const dynamic = 'force-dynamic';
export const maxDuration = 180; // o Instagram baixa e processa o vídeo antes de publicar

// Cron da Vercel (vercel.json), todo dia às 12h, 18h e 21h de Brasília: cada chamada publica um Reel marcado, se houver.
// Para segurar um vídeo, basta desmarcar "Vai para o Instagram" na matéria antes disso.
export async function GET(req: NextRequest) {
  if (!cronAutorizado(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  try {
    const r = await publicarReelDoDia();
    return NextResponse.json(r ? { publicado: true, ...r } : { publicado: false, motivo: 'nenhum Reel marcado' });
  } catch (e) {
    console.error('[instagram] Reel do dia falhou:', (e as Error).message);
    return NextResponse.json({ publicado: false, motivo: 'falha ao publicar' }, { status: 502 });
  }
}
