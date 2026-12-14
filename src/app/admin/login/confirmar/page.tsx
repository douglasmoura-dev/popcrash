import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { PRE_COOKIE, readToken } from '@/lib/admin-auth';
import { firstRegistrationOpen } from '@/lib/admin-passkey';
import { PasskeyButton } from './PasskeyClient';
import '../../admin.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Entrar', robots: { index: false, follow: false } };

// Depois de usuário + senha: só serve para cadastrar a primeira chave do aparelho.
export default async function ConfirmarPage() {
  if ((await readToken('pre', (await cookies()).get(PRE_COOKIE)?.value)) !== 'ok') redirect('/admin/login');
  if (!(await firstRegistrationOpen())) redirect('/admin/login');
  return (
    <main className="adm adm-center">
      <h1>Confirmar aparelho</h1>
      <p className="adm-hint">Confirme com a digital, o rosto ou o PIN deste aparelho.</p>
      <PasskeyButton mode="register" label="Confirmar" />
    </main>
  );
}
