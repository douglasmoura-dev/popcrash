'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { fuseCover, type ArtPick } from '../../actions';

// Um clique: funde as fotos que já existem (da montagem/matéria) numa arte só e aplica na matéria.
export function FuseButton({ id, picks }: { id: number; picks: ArtPick[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});

  async function run() {
    setBusy(true); setMsg({});
    const res = await fuseCover(id, picks);
    setBusy(false);
    if ('error' in res) return setMsg({ error: res.error });
    setMsg({ ok: 'Capa fundida aplicada.' });
    router.refresh();
  }

  return (
    <div className="adm-fuse">
      <button type="button" className="adm-btn adm-approve" onClick={run} disabled={busy}>
        {busy ? 'Fundindo…' : 'Fundir em uma arte'}
      </button>
      <small className="adm-hint">Junta numa arte só, estilo pôster, as fotos marcadas abaixo; sem elas, usa as da matéria ou busca nas fontes oficiais. Mantém os créditos.</small>
      {msg.error && <p className="adm-error" role="alert">{msg.error}</p>}
      {msg.ok && <p className="adm-ok" role="status">{msg.ok}</p>}
    </div>
  );
}
