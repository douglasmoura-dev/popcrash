'use client';

import { useEffect } from 'react';

// Backoffice aberto antes de um deploy: o botão chama uma Server Action/chunk que a versão nova não tem mais
// ("Failed to find Server Action", ChunkLoadError) e a tela virava "Application error" (Douglas, 16/12).
// Aqui a página recarrega sozinha uma vez (pega a versão nova); outros erros mostram a mensagem e um botão.
const VERSAO_VELHA = /Server Action|ChunkLoadError|Loading chunk|failed to fetch dynamically imported module|older or newer deployment/i;
const MARCA = 'adm-recarregou';

export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const velha = VERSAO_VELHA.test(String(error?.message ?? ''));
  useEffect(() => {
    if (!velha) return;
    const ultima = Number(sessionStorage.getItem(MARCA) ?? 0);
    if (Date.now() - ultima < 30_000) return; // já recarregou agora há pouco: não entra em loop
    sessionStorage.setItem(MARCA, String(Date.now()));
    window.location.reload();
  }, [velha]);
  return (
    <section className="adm-card" style={{ margin: 24 }}>
      <h2>{velha ? 'O backoffice foi atualizado' : 'Algo deu errado nesta tela'}</h2>
      <p>{velha ? 'Recarregando para a versão nova… Se não recarregar, toque no botão e repita o que estava fazendo.' : 'Nada foi perdido do que já estava salvo. Tente de novo.'}</p>
      <div className="adm-actions">
        <button type="button" className="adm-btn adm-approve" onClick={() => window.location.reload()}>Recarregar a página</button>
        {!velha && <button type="button" className="adm-btn" onClick={reset}>Tentar de novo</button>}
      </div>
    </section>
  );
}
