'use server';

import { hashPassword, MAX_PASSWORD } from '@/lib/admin-password';

// Só funciona enquanto o backoffice não tem senha configurada (ADMIN_PASSWORD_HASH vazia).
// A senha vai ao servidor só para calcular o hash e não é guardada nem registrada em log.
export async function generateHash(_: unknown, form: FormData): Promise<{ error?: string; hash?: string }> {
  if (process.env.ADMIN_PASSWORD_HASH) return { error: 'A senha já está configurada.' };
  const pw = String(form.get('password') ?? '');
  const again = String(form.get('again') ?? '');
  if (pw.length < 12 || pw.length > MAX_PASSWORD) return { error: 'A senha precisa ter de 12 a 1024 caracteres.' };
  if (pw !== again) return { error: 'As senhas não batem.' };
  return { hash: await hashPassword(pw) };
}
