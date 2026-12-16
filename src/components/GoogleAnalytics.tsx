import Script from 'next/script';

const GA_ID = 'G-WEGNEGBPTK';

// Só em produção de verdade: NODE_ENV também é 'production' nos previews da Vercel,
// por isso exige VERCEL_ENV === 'production'. Só pageview padrão, sem dados pessoais.
export function shouldLoadAnalytics(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === 'production' && env.VERCEL_ENV === 'production';
}

export default function GoogleAnalytics() {
  if (!shouldLoadAnalytics()) return null;
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />
      <Script id="ga4-init" strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}');`}
      </Script>
    </>
  );
}
