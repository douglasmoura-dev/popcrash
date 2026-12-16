import type { Metadata } from 'next';
import Link from 'next/link';
import { Institucional } from '@/components/Institucional';
import { CONTACT_EMAIL, INSTAGRAM_URL } from '@/lib/seo';

const DESC = 'Como falar com a redação do PopCrash: correções, sugestões de pauta e assuntos comerciais.';
export const metadata: Metadata = { title: 'Contato', description: DESC, alternates: { canonical: '/contato' } };

export default function Contato() {
  return (
    <Institucional path="/contato" titulo="Contato" descricao={DESC}>
      <p>
        Escreva para <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. Lemos todas as mensagens.
      </p>
      <p>
        No Instagram: <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer">@popcrashbr</a>.
      </p>
      <ul>
        <li>
          <strong>Correção:</strong> mande o link da matéria e o que está errado, de preferência com a fonte. Veja como
          tratamos correções na <Link href="/politica-editorial">política editorial</Link>.
        </li>
        <li>
          <strong>Crédito de imagem ou direitos:</strong> mande o link da matéria e a imagem em questão; removemos ou
          corrigimos o crédito.
        </li>
        <li>
          <strong>Sugestão de pauta, assessoria e assuntos comerciais:</strong> pelo mesmo e-mail.
        </li>
      </ul>
    </Institucional>
  );
}
