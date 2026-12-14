import type { AuthenticatorTransportFuture, WebAuthnCredential } from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';
import { db } from '@/lib/db';

// Passkeys do admin numa tabela própria e pequena (admin_passkeys); a tabela posts não muda.
// Guarda só a chave pública: o segredo fica no dispositivo do Douglas e nunca sai dele.
export const RP_ID = process.env.ADMIN_RP_ID || 'popcrash.com.br';
// O backoffice fica em backoffice.popcrash.com.br (e, até a virada, também na raiz e no www);
// o rpID (domínio raiz) vale para todos, então a passkey já cadastrada continua servindo.
export const ORIGINS: string[] = process.env.ADMIN_ORIGIN
  ? process.env.ADMIN_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean)
  : [`https://backoffice.${RP_ID}`, `https://${RP_ID}`, `https://www.${RP_ID}`];
export const RP_NAME = 'PopCrash Backoffice';

let ready: Promise<unknown> | null = null;
function ensureTable() {
  // Com a tabela já criada, não roda DDL: o papel do site (APP_DATABASE_URL) não tem CREATE no schema.
  ready ??= db
    .unsafe("SELECT to_regclass('admin_passkeys') AS t")
    .then(([r]) => r?.t ? null : db.unsafe(`CREATE TABLE IF NOT EXISTS admin_passkeys (
      id           TEXT PRIMARY KEY,
      public_key   TEXT NOT NULL,
      counter      BIGINT NOT NULL DEFAULT 0,
      transports   TEXT[] NOT NULL DEFAULT '{}',
      label        TEXT,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_used_at TIMESTAMPTZ
    )`))
    .catch((e) => {
      ready = null;
      throw e;
    });
  return ready;
}

export async function storedPasskeys(): Promise<WebAuthnCredential[]> {
  await ensureTable();
  const rows = await db.unsafe('SELECT id, public_key, counter, transports FROM admin_passkeys ORDER BY created_at');
  return rows.map((r) => ({
    id: String(r.id),
    publicKey: isoBase64URL.toBuffer(String(r.public_key)),
    counter: Number(r.counter),
    transports: (r.transports ?? []) as AuthenticatorTransportFuture[],
  }));
}

export async function passkeyCount() {
  await ensureTable();
  const [{ n }] = await db.unsafe('SELECT COUNT(*)::int AS n FROM admin_passkeys');
  return Number(n);
}

// Primeira passkey: liberada com usuário + senha só enquanto não existe nenhuma.
// ADMIN_PASSKEY_RESET=1 (env na Vercel) reabre esse caminho se o celular for perdido.
export async function firstRegistrationOpen() {
  return (await passkeyCount()) === 0 || process.env.ADMIN_PASSKEY_RESET === '1';
}

export async function savePasskey(c: { id: string; publicKey: Uint8Array; counter: number; transports?: AuthenticatorTransportFuture[] }, label: string) {
  await ensureTable();
  await db.unsafe(
    'INSERT INTO admin_passkeys (id, public_key, counter, transports, label) VALUES ($1, $2, $3, $4, $5)',
    [c.id, isoBase64URL.fromBuffer(c.publicKey as Uint8Array<ArrayBuffer>), c.counter, c.transports ?? [], label.slice(0, 120)],
  );
}

// Contador de assinaturas atualizado a cada login (ajuda a detectar autenticador clonado quando ele informa contador).
export async function touchPasskey(id: string, counter: number) {
  await db.unsafe('UPDATE admin_passkeys SET counter = $1, last_used_at = now() WHERE id = $2', [counter, id]);
}
