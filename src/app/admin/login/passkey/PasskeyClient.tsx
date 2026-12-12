'use client';

import { useState } from 'react';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { authOptions, authVerify, regOptions, regVerify } from './actions';

export function PasskeyLogin() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    setError(null);
    try {
      const opts = await authOptions();
      if (opts.error) return setError(opts.error);
      const err = await authVerify(await startAuthentication({ optionsJSON: opts.ok! }));
      if (err) setError(err);
      else window.location.href = '/admin';
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falhou.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="adm-login">
      <button className="adm-btn adm-approve" onClick={go} disabled={busy}>{busy ? 'Aguardando…' : 'Entrar com passkey'}</button>
      {error && <p className="adm-error">{error}</p>}
    </div>
  );
}

export function PasskeyRegister() {
  const [error, setError] = useState<string | null>(null);
  const [env, setEnv] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    setError(null);
    try {
      const opts = await regOptions();
      if (opts.error) return setError(opts.error);
      const res = await regVerify(await startRegistration({ optionsJSON: opts.ok! }));
      if (res.error) setError(res.error);
      else setEnv(res.env ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falhou.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="adm-login">
      {!env && <button className="adm-btn adm-approve" onClick={go} disabled={busy}>{busy ? 'Aguardando…' : 'Cadastrar passkey'}</button>}
      {error && <p className="adm-error">{error}</p>}
      {env && (
        <>
          <p>Passkey criada. Para ativar, na Vercel (popcrashportal → Settings → Environment Variables) salve:</p>
          <p><strong>ADMIN_PASSKEYS</strong></p>
          <textarea readOnly value={env} rows={6} className="adm-env" onFocus={(e) => e.currentTarget.select()} />
          <p>Depois faça um redeploy e entre de novo. Só funciona depois disso.</p>
        </>
      )}
    </div>
  );
}
