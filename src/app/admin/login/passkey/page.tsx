import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { PRE_COOKIE, readToken } from '@/lib/admin-auth';
import { firstRegistrationOpen } from '@/lib/admin-passkey';
import { PasskeyButton } from './PasskeyClient';
import '../../admin.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Backoffice', robots: { index: false, follow: false } };

// Depois de usuário + senha: só serve para cadastrar a primeira passkey.
export default async function PasskeyPage() {
  if ((await readToken('pre', (await cookies()).get(PRE_COOKIE)?.value)) !== 'ok') redirect('/admin/login');
  if (!(await firstRegistrationOpen())) redirect('/admin/login');
  return (
    <main className="adm adm-center">
      <h1>PopCrash · Backoffice</h1>
      <p>Usuário e senha ok. Agora cadastre a passkey deste aparelho (digital, rosto ou PIN). Nas próximas vezes você entra só com ela.</p>
      <PasskeyButton mode="register" label="Cadastrar passkey e entrar" />
    </main>
  );
}
