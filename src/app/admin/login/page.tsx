import { LoginForm } from './LoginForm';
import '../admin.css';

export const metadata = { title: 'Backoffice', robots: { index: false, follow: false } };

export default function LoginPage() {
  return (
    <main className="adm adm-center">
      <h1>PopCrash · Backoffice</h1>
      <LoginForm />
    </main>
  );
}
