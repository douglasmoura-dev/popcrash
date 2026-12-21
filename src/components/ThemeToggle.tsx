'use client';

import { useEffect, useState } from 'react';
import { THEME_COLORS, THEME_KEY, type Theme } from '@/lib/theme';

function aplicar(tema: Theme) {
  document.documentElement.dataset.theme = tema;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[tema]);
}

/** Botão do topo que alterna modo escuro/claro e guarda a escolha no navegador. */
export function ThemeToggle() {
  const [tema, setTema] = useState<Theme | null>(null);

  useEffect(() => {
    setTema(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  }, []);

  function alternar() {
    const novo: Theme = tema === 'light' ? 'dark' : 'light';
    aplicar(novo);
    try {
      localStorage.setItem(THEME_KEY, novo);
    } catch (e) {
      // Navegação privada/armazenamento bloqueado: o tema vale só nesta página.
      console.warn('popcrash: não deu para salvar o tema', e);
    }
    setTema(novo);
  }

  const claro = tema === 'light';
  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={alternar}
      aria-pressed={claro}
      aria-label={claro ? 'Mudar para o modo escuro' : 'Mudar para o modo claro'}
      title={claro ? 'Modo escuro' : 'Modo claro'}
    >
      {claro ? (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      )}
      <span>{claro ? 'Escuro' : 'Claro'}</span>
    </button>
  );
}
