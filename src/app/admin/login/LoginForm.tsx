'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { login } from '../actions';

function Submit() {
  const { pending } = useFormStatus();
  return <button className="adm-btn adm-approve" disabled={pending}>{pending ? 'Entrando…' : 'Entrar'}</button>;
}

export function LoginForm() {
  const [error, action] = useFormState(login, null);
  return (
    <form action={action} className="adm-login">
      <label htmlFor="password">Senha</label>
      <input id="password" name="password" type="password" autoComplete="current-password" required autoFocus />
      {error && <p className="adm-error">{error}</p>}
      <Submit />
    </form>
  );
}
