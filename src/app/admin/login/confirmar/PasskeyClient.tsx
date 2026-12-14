'use client';

import { useState } from 'react';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { authOptions, authVerify, regOptions, regVerify } from './actions';
import { Turnstile } from '../Turnstile';

type Mode = 'login' | 'register';

// Um botão para entrar com a passkey ou para cadastrar uma nova (no celular: digital ou rosto).
export function PasskeyButton({ mode, label, next = '/admin', sitekey }: { mode: Mode; label: string; next?: string; sitekey?: string }) {
  const [error, setError] = useState<string | null>(null);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const needCaptcha = mode === 'login' && Boolean(sitekey);
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'login') {
        const opts = await authOptions(captcha ?? undefined);
        setCaptcha(null); // token é de uso único
        if (opts.error) return setError(opts.error);
        const r = await authVerify(await startAuthentication({ optionsJSON: opts.ok! }));
        if (r.error) return setError(r.error);
      } else {
        const opts = await regOptions();
        if (opts.error) return setError(opts.error);
        const r = await regVerify(await startRegistration({ optionsJSON: opts.ok! }));
        if (r.error) return setError(r.error);
      }
      window.location.href = next;
    } catch (e) {
      // Cancelar a digital no aparelho cai aqui.
      setError(e instanceof Error && e.name === 'NotAllowedError' ? 'Cancelado.' : 'Não foi possível entrar.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="adm-login">
      {needCaptcha && <Turnstile key={error ?? 'ok'} sitekey={sitekey!} onToken={setCaptcha} />}
      <button className="adm-btn adm-approve" onClick={go} disabled={busy || (needCaptcha && !captcha)}>{busy ? 'Aguardando…' : label}</button>
      {error && <p className="adm-error">{error}</p>}
    </div>
  );
}
