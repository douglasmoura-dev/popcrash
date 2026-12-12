import { notFound } from 'next/navigation';
import { HashForm } from './HashForm';
import '../../admin.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Backoffice', robots: { index: false, follow: false } };

// Configuração inicial sem terminal: só existe enquanto ADMIN_PASSWORD_HASH não está configurada.
export default function GerarHashPage() {
  if (process.env.ADMIN_PASSWORD_HASH) notFound();
  return (
    <main className="adm adm-center">
      <h1>PopCrash · Backoffice</h1>
      <p>Configuração inicial: escolha a senha do backoffice. O hash gerado vai para a Vercel; a senha não é guardada.</p>
      <HashForm />
    </main>
  );
}
