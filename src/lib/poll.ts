import { createHash } from 'node:crypto';
import { db } from '@/lib/db';
import { splitContent } from '../../scripts/a2ui.mjs';
import { pollKey } from './poll-key';

// Votos das enquetes (#53) numa tabela própria (poll_votes); posts não muda.
// Um voto por pessoa por enquete: voter = hash de IP + navegador com sal (nada pessoal fica gravado).
let ready: Promise<unknown> | null = null;
function ensureTable() {
  ready ??= (async () => {
    await db.unsafe(`CREATE TABLE IF NOT EXISTS poll_votes (
      post_slug  TEXT NOT NULL,
      poll       TEXT NOT NULL,
      opcao      SMALLINT NOT NULL CHECK (opcao BETWEEN 0 AND 3),
      voter      TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (post_slug, poll, voter)
    )`);
    // Mesmo padrão do lock-public: RLS ligado e sem acesso para anon/authenticated (o app usa o dono).
    await db.unsafe('ALTER TABLE poll_votes ENABLE ROW LEVEL SECURITY');
    await db.unsafe(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON poll_votes FROM anon; END IF;
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON poll_votes FROM authenticated; END IF;
    END $$`);
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

export const voterHash = (ip: string, ua: string) =>
  createHash('sha256').update(`${process.env.POLL_SALT || 'popcrash-enquete'}|${ip}|${ua}`).digest('base64url');

// Enquete da matéria publicada com essa chave (o que vem do cliente nunca é confiável).
async function findPoll(slug: string, poll: string) {
  const [post] = await db`SELECT content FROM posts WHERE slug = ${slug} AND status = 'published'`;
  if (!post) return null;
  const b = splitContent(post.content).blocks.find((x: any) => x.component === 'Enquete' && pollKey(x.pergunta) === poll);
  return b ? { pergunta: b.pergunta as string, opcoes: b.opcoes as string[] } : null;
}

export async function results(slug: string, poll: string, opcoes: number) {
  const rows = await db`SELECT opcao, count(*)::int AS n FROM poll_votes WHERE post_slug = ${slug} AND poll = ${poll} GROUP BY opcao`;
  const counts = Array.from({ length: opcoes }, () => 0);
  for (const r of rows) if (r.opcao < opcoes) counts[r.opcao] = r.n;
  return counts;
}

export async function vote(slug: string, poll: string, opcao: number, voter: string) {
  const p = await findPoll(slug, poll);
  if (!p || !Number.isInteger(opcao) || opcao < 0 || opcao >= p.opcoes.length) return null;
  await ensureTable();
  await db`INSERT INTO poll_votes (post_slug, poll, opcao, voter) VALUES (${slug}, ${poll}, ${opcao}, ${voter}) ON CONFLICT DO NOTHING`;
  return { ...p, counts: await results(slug, poll, p.opcoes.length) };
}
