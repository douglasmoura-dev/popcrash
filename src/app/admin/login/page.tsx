import Link from 'next/link';
import { firstRegistrationOpen } from '@/lib/admin-passkey';
import { signingKey } from '@/lib/admin-auth';
import { PasskeyButton } from './passkey/PasskeyClient';
import { LoginForm } from './LoginForm';
import '../admin.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Backoffice', robots: { index: false, follow: false } };

// Com passkey cadastrada: entra só com ela. Sem nenhuma: usuário e senha, para cadastrar a primeira.
export default async function LoginPage() {
  if (!signingKey()) {
    return (
      <main className="adm adm-center">
        <h1>PopCrash · Backoffice</h1>
        <p>O backoffice ainda não tem senha. <Link href="/admin/login/gerar-hash">Configure aqui</Link>.</p>
      </main>
    );
  }
  const firstTime = await firstRegistrationOpen();
  return (
    <main className="adm adm-center">
      <h1>PopCrash · Backoffice</h1>
      {firstTime ? (
        <>
          <p>Primeiro acesso: entre com usuário e senha para cadastrar sua passkey.</p>
          <LoginForm />
        </>
      ) : (
        <PasskeyButton mode="login" label="Entrar com passkey (digital)" />
      )}
    </main>
  );
}
