// Host principal na Vercel é o www (o apex redireciona para ele): canonical, sitemaps e JSON-LD
// precisam apontar para a URL final, sem redirect no meio.
export const SITE_URL = (process.env.SITE_URL || 'https://www.popcrash.com.br').replace(/\/+$/, '');
export const SITE_NAME = 'PopCrash';
export const LOGO_URL = `${SITE_URL}/brand/app-icon-512.png`;

// URL absoluta a partir de um caminho do site (capas locais em /covers viram absolutas).
export const absUrl = (pathOrUrl: string) => (pathOrUrl.startsWith('/') ? `${SITE_URL}${pathOrUrl}` : pathOrUrl);

// Corta no limite de palavra, para títulos e descrições.
export function clip(text: string, max: number) {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max / 2)).trim()}…`;
}

// JSON-LD seguro para <script>: escapa < para não fechar a tag com dados do banco.
export const jsonLd = (data: unknown) => ({
  __html: JSON.stringify(data).replace(/</g, '\\u003c'),
});

export const publisher = {
  '@type': 'NewsMediaOrganization',
  '@id': `${SITE_URL}/#org`,
  name: SITE_NAME,
  url: SITE_URL,
  logo: { '@type': 'ImageObject', url: LOGO_URL, width: 512, height: 512 },
  // Página que explica como as matérias são feitas (fonte citada, crédito de imagem, revisão).
  publishingPrinciples: `${SITE_URL}/politica-editorial`,
  correctionsPolicy: `${SITE_URL}/politica-editorial`,
  contactPoint: { '@type': 'ContactPoint', contactType: 'editorial', email: 'contato@popcrash.com.br', url: `${SITE_URL}/contato` },
};

export const xmlEscape = (s: string) =>
  s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);

// Autoria: as matérias são da redação (texto feito com IA e checado antes de publicar).
export const AUTHOR = {
  slug: 'redacao-popcrash',
  name: 'Redação PopCrash',
  path: '/autor/redacao-popcrash',
};
// Bio curta da redação: vai no JSON-LD de toda matéria e no llms.txt (IA cita melhor autor com descrição).
export const AUTHOR_BIO =
  'A Redação PopCrash apura e escreve as notícias com ajuda de IA a partir de fontes públicas; cada matéria passa por checagem de fatos, imagem e crédito antes de ir ao ar.';
export const authorLd = {
  '@type': 'Organization',
  '@id': `${SITE_URL}${AUTHOR.path}#author`,
  name: AUTHOR.name,
  url: `${SITE_URL}${AUTHOR.path}`,
  description: AUTHOR_BIO,
  parentOrganization: { '@id': `${SITE_URL}/#org` },
};

// Canal público de contato (Email Routing da Cloudflare encaminha para a caixa do responsável).
export const CONTACT_EMAIL = 'contato@popcrash.com.br';
