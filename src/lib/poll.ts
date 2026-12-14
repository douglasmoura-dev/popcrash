import { createHmac } from 'node:crypto';
import { db } from '@/lib/db';
import { splitContent, leaves } from '../../scripts/a2ui.mjs';
import { pollKey } from './poll-key';

// Votos das enquetes (#53) numa tabela própria (poll_votes); posts não muda.
// Um voto por pessoa por enquete: voter = HMAC de IP + navegador com sal secreto (nada pessoal fica gravado).
let ready: Promise<unknown> | null = null;
function ensureTable() {
  ready ??= (async () => {
    // Com a tabela já criada, não roda DDL: o papel do site (APP_DATABASE_URL) não tem CREATE nem é dono.
    const [{ t }] = await db.unsafe("SELECT to_regclass('poll_votes') AS t");
    if (t) return;
    await db.unsafe(`CREATE TABLE IF NOT EXISTS poll_votes (
      post_slug  TEXT NOT NULL,
      poll       TEXT NOT NULL,
      opcao      SMALLINT NOT NULL CHECK (opcao BETWEEN 0 AND 3),
      voter      TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (post_slug, poll, voter)
    )`);
    // Mesmo padrão do lock-public: RLS ligado, sem policy e sem acesso para anon/authenticated.
    // De propósito: só o app (dono da tabela, que ignora RLS) lê e grava votos.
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

// Sal secreto e estável: POLL_SALT (env do servidor, 32+ caracteres, gerar com `openssl rand -hex 32`).
// Sem ele a votação fica desligada. Trocar o POLL_SALT zera a deduplicação (quem já votou pode votar de novo):
// é aceito de propósito, enquete é de opinião e não tem valor de registro. Não trocar sem motivo.
export const pollEnabled = () => (process.env.POLL_SALT ?? '').length >= 32;
export function voterHash(ip: string, ua: string) {
  const salt = process.env.POLL_SALT;
  if (!salt || salt.length < 32) throw new Error('POLL_SALT ausente');
  return createHmac('sha256', salt).update([ip, ua].join('|')).digest('base64url');
}

type Bloco = { component?: string; pergunta?: string; opcoes?: string[] };

// Enquete da matéria publicada com essa chave (o que vem do cliente nunca é confiável).
async function findPoll(slug: string, poll: string) {
  const [post] = await db`
    SELECT content FROM posts
    WHERE slug = ${slug} AND status = 'published'
  `;
  if (!post) return null;
  // Enquete pode estar dentro de uma Secao (#82): procura nos blocos folha.
  const blocks: Bloco[] = leaves(splitContent(post.content).blocks);
  const b = blocks.find((x) => x.component === 'Enquete' && typeof x.pergunta === 'string' && pollKey(x.pergunta) === poll);
  return b?.pergunta && b.opcoes ? { pergunta: b.pergunta, opcoes: b.opcoes } : null;
}

export async function results(slug: string, poll: string, opcoes: number) {
  const rows = await db`
    SELECT opcao, count(*)::int AS n FROM poll_votes
    WHERE post_slug = ${slug} AND poll = ${poll}
    GROUP BY opcao
  `;
  const counts = Array.from({ length: opcoes }, () => 0);
  for (const r of rows) if (r.opcao < opcoes) counts[r.opcao] = r.n;
  return counts;
}

// Resultado sem votar (#81): só de enquete que existe numa matéria publicada.
export async function pollResults(slug: string, poll: string) {
  const p = await findPoll(slug, poll);
  if (!p) return null;
  await ensureTable();
  return { ...p, counts: await results(slug, poll, p.opcoes.length) };
}

export async function vote(slug: string, poll: string, opcao: number, voter: string) {
  const p = await findPoll(slug, poll);
  if (!p || !Number.isInteger(opcao) || opcao < 0 || opcao >= p.opcoes.length) return null;
  await ensureTable();
  await db`
    INSERT INTO poll_votes (post_slug, poll, opcao, voter)
    VALUES (${slug}, ${poll}, ${opcao}, ${voter})
    ON CONFLICT DO NOTHING
  `;
  return { ...p, counts: await results(slug, poll, p.opcoes.length) };
}
