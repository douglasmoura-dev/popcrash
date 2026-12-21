import Link from 'next/link';
import { Logo, LogoMono } from './Logo';
import { NICHES, formatDate, nichePath } from './niches';
import { NewsletterForm } from './NewsletterForm';
import { ThemeToggle } from './ThemeToggle';

export function SiteHeader({ active }: { active?: string | null }) {
  return (
    <header className="site-header">
      <div className="topbar">
        <div className="container topbar-inner">
          <span className="topbar-date">{formatDate(new Date(), true)}</span>
          <span className="topbar-right">
            <span className="topbar-tagline">Games · Cultura Pop · Tech</span>
            <ThemeToggle />
          </span>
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
          <Link href="/busca" className="nav-link nav-search" aria-label="Buscar matérias">
            Buscar
          </Link>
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
          <NewsletterForm compact />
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
        <nav className="footer-institucional" aria-label="Institucional">
          <Link href="/sobre">Sobre</Link>
          <Link href="/politica-editorial">Política editorial</Link>
          <Link href="/autor/redacao-popcrash">Redação</Link>
          <Link href="/contato">Contato</Link>
          <a href="https://www.instagram.com/popcrashbr/" target="_blank" rel="noopener noreferrer me">Instagram</a>
          <Link href="/privacidade">Privacidade</Link>
          <Link href="/termos">Termos de uso</Link>
          <a href="/feed.xml" type="application/rss+xml">RSS</a>
        </nav>
        © {new Date().getFullYear()} PopCrash. Imagens com crédito e licença indicados em cada matéria; cada
        matéria cita e linka a fonte original.
        <p className="footer-tmdb">
          {/* Logo oficial do TMDB (página de atribuição deles). */}
          <a href="https://www.themoviedb.org/" target="_blank" rel="noopener noreferrer" aria-label="TMDB">
            <img src="https://www.themoviedb.org/assets/2/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg" alt="TMDB" width={96} height={12} loading="lazy" />
          </a>
          This product uses the TMDB API but is not endorsed or certified by TMDB.
        </p>
      </div>
    </footer>
  );
}
