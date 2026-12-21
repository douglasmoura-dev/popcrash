'use client';

import { Analytics } from '@vercel/analytics/next';
import { urlParaAnalytics } from '@/lib/analytics-url';

// Web Analytics da Vercel (sem cookies). Plano Hobby: 50 mil eventos/mês grátis; acima disso a coleta pausa, sem cobrança.
export default function VercelAnalytics() {
  return (
    <Analytics
      beforeSend={(event) => {
        const url = urlParaAnalytics(event.url);
        return url ? { ...event, url } : null;
      }}
    />
  );
}
