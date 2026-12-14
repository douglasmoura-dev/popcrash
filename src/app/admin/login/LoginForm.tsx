'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { login } from '../actions';
import { Turnstile } from './Turnstile';

function Submit() {
  const { pending } = useFormStatus();
  return <button className="adm-btn adm-approve" disabled={pending}>{pending ? 'Entrando…' : 'Entrar'}</button>;
}

export function LoginForm({ sitekey }: { sitekey?: string }) {
  const [error, action] = useActionState(login, null);
  return (
    <form action={action} className="adm-login">
      <label htmlFor="user">Usuário</label>
      <input id="user" name="user" autoComplete="username" required autoFocus />
      <label htmlFor="password">Senha</label>
      <input id="password" name="password" type="password" autoComplete="current-password" required />
      {sitekey && <Turnstile key={error ?? 'ok'} sitekey={sitekey} onToken={(t) => { const i = document.getElementById('cf-token') as HTMLInputElement | null; if (i) i.value = t ?? ''; }} />}
      <input type="hidden" name="captcha" id="cf-token" />
      {error && <p className="adm-error">{error}</p>}
      <Submit />
    </form>
  );
}
