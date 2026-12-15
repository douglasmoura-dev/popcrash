// #273: fila do reprocessamento (só leitura): ids elegíveis em ordem de prioridade, sem os já refeitos na versão
// atual do motor. Uso: node scripts/refazer-fila.mjs [max]   (REFAZER_FORCAR=1 inclui os já refeitos)
import postgres from 'postgres';
import { fila, MOTOR_VERSAO } from './refazer.mjs';

const db = postgres(process.env.DATABASE_URL);
try {
  const rows = await db.unsafe("select id, status::text as status, source_url, content from posts where status::text = 'published'");
  const max = Number(process.argv[2]) || Infinity;
  const ids = fila(rows, { forcar: process.env.REFAZER_FORCAR === '1', max });
  for (const r of ids) console.log(r.id);
  console.error(`[fila] versão ${MOTOR_VERSAO}: ${ids.length} de ${rows.length} publicadas na fila`);
} finally {
  await db.end();
}
