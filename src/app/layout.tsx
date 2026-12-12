import type { Metadata, Viewport } from 'next';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800-italic.css';
import '@fontsource/barlow-condensed/900-italic.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'PopCrash — Games, Cultura Pop & Entretenimento',
  description: 'As melhores notícias de games, cultura pop e entretenimento.',
  metadataBase: new URL(process.env.SITE_URL || 'https://popcrash.com.br'),
  openGraph: { siteName: 'PopCrash', locale: 'pt_BR', type: 'website' },
};

export const viewport: Viewport = { themeColor: '#0e0e0e' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}