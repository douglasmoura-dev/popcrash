'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { login } from '../actions';

function Submit() {
  const { pending } = useFormStatus();
  return <button className="adm-btn adm-approve" disabled={pending}>{pending ? 'Entrando…' : 'Entrar'}</button>;
}

export function LoginForm() {
  const [error, action] = useActionState(login, null);
  return (
    <form action={action} className="adm-login">
      <label htmlFor="user">Usuário</label>
      <input id="user" name="user" autoComplete="username" required autoFocus />
      <label htmlFor="password">Senha</label>
      <input id="password" name="password" type="password" autoComplete="current-password" required />
      {error && <p className="adm-error">{error}</p>}
      <Submit />
    </form>
  );
}
