'use client';

import { useFormState } from 'react-dom';
import { generateHash } from './actions';

export function HashForm() {
  const [state, action] = useFormState(generateHash, {});
  if (state.hash) {
    return (
      <div className="adm-login">
        <p>Na Vercel (popcrashportal → Settings → Environment Variables) crie:</p>
        <p><strong>ADMIN_PASSWORD_HASH</strong></p>
        <textarea readOnly value={state.hash} rows={3} className="adm-env" onFocus={(e) => e.currentTarget.select()} />
        <p>e <strong>ADMIN_USER</strong> com o usuário que quiser. Faça o redeploy e entre em /admin. Esta página se desliga sozinha depois disso.</p>
      </div>
    );
  }
  return (
    <form action={action} className="adm-login">
      <label htmlFor="password">Nova senha</label>
      <input id="password" name="password" type="password" autoComplete="new-password" required minLength={12} />
      <label htmlFor="again">Repita a senha</label>
      <input id="again" name="again" type="password" autoComplete="new-password" required minLength={12} />
      {state.error && <p className="adm-error">{state.error}</p>}
      <button className="adm-btn adm-approve">Gerar hash</button>
    </form>
  );
}
