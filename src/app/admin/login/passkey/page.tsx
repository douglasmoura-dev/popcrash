import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { PRE_COOKIE, readToken } from '@/lib/admin-auth';
import { registrationOpen, storedPasskeys } from '@/lib/admin-passkey';
import { PasskeyLogin, PasskeyRegister } from './PasskeyClient';
import '../../admin.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Backoffice', robots: { index: false, follow: false } };

export default async function PasskeyPage() {
  if ((await readToken('pre', cookies().get(PRE_COOKIE)?.value)) !== 'ok') redirect('/admin/login');
  const hasKeys = storedPasskeys().length > 0;
  return (
    <main className="adm adm-center">
      <h1>PopCrash · Backoffice</h1>
      <p>Usuário e senha ok. Agora confirme com a sua passkey.</p>
      {hasKeys && <PasskeyLogin />}
      {registrationOpen() && (
        <>
          {hasKeys && <h2>Adicionar outra passkey</h2>}
          {!hasKeys && <p>Nenhuma passkey cadastrada ainda. Cadastre a primeira neste dispositivo.</p>}
          <PasskeyRegister />
        </>
      )}
    </main>
  );
}
