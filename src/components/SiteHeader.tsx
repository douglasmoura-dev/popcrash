import Link from 'next/link';
import { Logo } from './Logo';
import { NICHES } from './niches';

export function SiteHeader({ active }: { active?: string | null }) {
  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link href="/" aria-label="PopCrash, página inicial">
          <Logo />
        </Link>
        <nav className="nav" aria-label="Categorias">
          <Link href="/" className={!active ? 'nav-link is-active' : 'nav-link'}>
            Tudo
          </Link>
          {NICHES.map(({ key, label }) => (
            <Link
              key={key}
              href={`/?niche=${key}`}
              className={active === key ? `nav-link is-active n-${key}` : `nav-link n-${key}`}
            >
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
      <div className="container footer-inner">
        <Logo size={28} />
        <p>Games, cultura pop e tecnologia, todo dia.</p>
        <p className="muted">
          © {new Date().getFullYear()} PopCrash. Imagens com crédito e licença indicados em cada matéria.
        </p>
      </div>
    </footer>
  );
}
