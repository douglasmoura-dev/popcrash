import { jsonLd } from '@/lib/seo';

// Único ponto que injeta JSON-LD. Precisa de HTML cru (texto em <script> não pode ser escapado pelo React);
// jsonLd() escapa todo "<" (vira \u003c), então nenhum dado do banco fecha a tag.
export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(data)} />;
}
