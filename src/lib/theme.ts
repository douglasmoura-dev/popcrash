export type Theme = 'dark' | 'light';

export const THEME_KEY = 'popcrash-tema';
export const THEME_COLORS: Record<Theme, string> = { dark: '#0e0e0e', light: '#f4f4f2' };

/**
 * Roda no <head> antes da pintura: aplica o tema salvo e evita o "piscar" escuro→claro.
 * Padrão é escuro (identidade da marca). O /admin fica sempre escuro.
 */
export const THEME_INIT_SCRIPT = `(function(){try{if(location.pathname.indexOf('/admin')===0)return;var t=localStorage.getItem('${THEME_KEY}');if(t==='light'){document.documentElement.dataset.theme='light';var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content','${THEME_COLORS.light}');}}catch(e){console.warn('popcrash: tema salvo indisponível',e);}})();`;
