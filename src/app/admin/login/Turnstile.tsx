'use client';

import { useEffect, useRef } from 'react';

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
declare global { interface Window { turnstile?: TurnstileApi } }

const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

function loadScript(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  return new Promise((resolve, reject) => {
    let s = document.querySelector<HTMLScriptElement>(`script[src="${SRC}"]`);
    if (!s) {
      s = document.createElement('script');
      s.src = SRC;
      s.async = true;
      document.head.appendChild(s);
    }
    s.addEventListener('load', () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile'))));
    s.addEventListener('error', () => reject(new Error('turnstile')));
  });
}

// Antibot da Cloudflare: entrega o token em onToken (e null quando expira). name="cf-turnstile-response" vai no form.
export function Turnstile({ sitekey, onToken }: { sitekey: string; onToken?: (t: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const cb = useRef(onToken);
  cb.current = onToken;
  useEffect(() => {
    let id: string | null = null;
    let dead = false;
    loadScript().then((api) => {
      if (dead || !box.current) return;
      id = api.render(box.current, {
        sitekey, theme: 'dark', language: 'pt-br',
        callback: (t: string) => cb.current?.(t),
        'expired-callback': () => cb.current?.(null),
        'error-callback': () => cb.current?.(null),
      });
    }).catch(() => cb.current?.(null));
    return () => { dead = true; if (id && window.turnstile) window.turnstile.remove(id); };
  }, [sitekey]);
  return <div ref={box} className="adm-turnstile" />;
}
