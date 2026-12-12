import Link from 'next/link';
import { Logo, LogoMono } from './Logo';
import { NICHES, formatDate, nichePath } from './niches';

export function SiteHeader({ active }: { active?: string | null }) {
  return (
    <header className="site-header">
      <div className="topbar">
        <div className="container topbar-inner">
          <span className="topbar-date">{formatDate(new Date(), true)}</span>
          <span className="topbar-tagline">Games · Cultura Pop · Tech</span>
        </div>
      </div>
      <div className="container header-inner">
        <Link href="/" aria-label="PopCrash, página inicial" className="header-logo">
          <Logo />
        </Link>
        <nav className="nav" aria-label="Categorias">
          <Link href="/" className={!active ? 'nav-link is-active' : 'nav-link'}>
            Início
          </Link>
          {NICHES.map(({ key, label }) => (
            <Link key={key} href={nichePath(key)} className={active === key ? 'nav-link is-active' : 'nav-link'}>
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-stripe" aria-hidden="true" />
      <div className="container footer-inner">
        <div className="footer-brand">
          <LogoMono />
          <p>Notícias de games, cultura pop e tecnologia, todo dia.</p>
        </div>
        <nav className="footer-nav" aria-label="Categorias">
          {NICHES.map(({ key, label }) => (
            <Link key={key} href={nichePath(key)}>
              {label}
            </Link>
          ))}
        </nav>
      </div>
      <div className="container footer-legal">
        © {new Date().getFullYear()} PopCrash. Imagens com crédito e licença indicados em cada matéria.
      </div>
    </footer>
  );
}
