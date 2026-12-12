'use client';

import { useState } from 'react';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { authOptions, authVerify, regOptions, regVerify } from './actions';

type Mode = 'login' | 'register';

// Um botão para entrar com a passkey ou para cadastrar uma nova (no celular: digital ou rosto).
export function PasskeyButton({ mode, label, next = '/admin' }: { mode: Mode; label: string; next?: string }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'login') {
        const opts = await authOptions();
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
      setError(e instanceof Error && e.name === 'NotAllowedError' ? 'Cancelado.' : 'Não deu certo, tente de novo.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="adm-login">
      <button className="adm-btn adm-approve" onClick={go} disabled={busy}>{busy ? 'Aguardando…' : label}</button>
      {error && <p className="adm-error">{error}</p>}
    </div>
  );
}
