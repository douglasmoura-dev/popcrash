import type { Metadata, Viewport } from 'next';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800-italic.css';
import '@fontsource/barlow-condensed/900-italic.css';
import './globals.css';
import { SITE_NAME, SITE_URL } from '@/lib/seo';
import { THEME_COLORS, THEME_INIT_SCRIPT } from '@/lib/theme';
import Script from 'next/script';
import GoogleAnalytics, { shouldLoadAnalytics } from '@/components/GoogleAnalytics';
import VercelAnalytics from '@/components/VercelAnalytics';

export const metadata: Metadata = {
  title: { default: 'PopCrash: notícias de games, cultura pop e tecnologia', template: '%s | PopCrash' },
  description:
    'Notícias de games, cultura pop, filmes, séries, animes e tecnologia, atualizadas todo dia pelo PopCrash.',
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  openGraph: { siteName: SITE_NAME, locale: 'pt_BR', type: 'website' },
  twitter: { card: 'summary_large_image' },
  robots: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 },
};

export const viewport: Viewport = { themeColor: THEME_COLORS.dark };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" data-theme="dark" suppressHydrationWarning>
      <head>
        {/* Tema salvo (claro/escuro) aplicado antes da pintura. */}
        <Script id="tema-inicial" strategy="beforeInteractive">
          {THEME_INIT_SCRIPT}
        </Script>
        {/* Fora do metadata: alternates das páginas (canonical) substituiriam este link. */}
        <link rel="alternate" type="application/rss+xml" title="PopCrash" href={`${SITE_URL}/feed.xml`} />
      </head>
      <body>
        {children}
        <GoogleAnalytics />
        {shouldLoadAnalytics() && <VercelAnalytics />}
      </body>
    </html>
  );
}