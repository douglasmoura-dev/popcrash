import { firstRegistrationOpen } from '@/lib/admin-passkey';
import { signingKey } from '@/lib/admin-auth';
import { PasskeyButton } from './confirmar/PasskeyClient';
import { LoginForm } from './LoginForm';
import '../admin.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Entrar', robots: { index: false, follow: false } };

// Tela neutra: não diz como o acesso funciona. Com chave cadastrada entra só com ela;
// sem nenhuma, usuário e senha para cadastrar a primeira.
export default async function LoginPage() {
  if (!signingKey()) {
    // Sem config: detalhes só no log do servidor.
    console.warn('[admin] login sem ADMIN_USER/ADMIN_PASSWORD_HASH configurados');
    return (
      <main className="adm adm-center">
        <h1>Entrar</h1>
        <p className="adm-hint">Indisponível no momento.</p>
      </main>
    );
  }
  const firstTime = await firstRegistrationOpen();
  return (
    <main className="adm adm-center">
      <h1>Entrar</h1>
      {firstTime ? <LoginForm /> : <PasskeyButton mode="login" label="Entrar" />}
    </main>
  );
}
