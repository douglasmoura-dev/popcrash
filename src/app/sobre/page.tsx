import type { Metadata } from 'next';
import Link from 'next/link';
import { Institucional } from '@/components/Institucional';
import { NICHES } from '@/components/niches';
import { AUTHOR, CONTACT_EMAIL, EDITOR } from '@/lib/seo';

const DESC = 'O que é o PopCrash, o que cobrimos e quem publica.';
export const metadata: Metadata = { title: 'Sobre', description: DESC, alternates: { canonical: '/sobre' } };

export default function Sobre() {
  return (
    <Institucional path="/sobre" titulo="Sobre o PopCrash" descricao={DESC}>
      <p>
        O PopCrash é um site brasileiro de notícias, em português, atualizado todo dia. Cobrimos:
      </p>
      <ul>
        {NICHES.map((n) => (
          <li key={n.key}>
            <Link href={`/categoria/${n.slug}`}>{n.label}</Link>: {n.description.replace(/^Notícias de [^:]+: ?/, '')}
          </li>
        ))}
      </ul>
      <p>
        As matérias são assinadas pela <Link href={AUTHOR.path}>{AUTHOR.name}</Link>, que apura e escreve com ajuda de
        inteligência artificial a partir de fontes públicas. Toda matéria cita e linka a fonte original e traz o crédito da
        imagem. Os detalhes de como trabalhamos estão na <Link href="/politica-editorial">política editorial</Link>.
      </p>
      <p>
        O responsável editorial é <Link href={EDITOR.path}>{EDITOR.name}</Link>, fundador do PopCrash, que revisa e aprova
        as matérias antes de irem ao ar.
      </p>
      <p>
        Fale com a gente em <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
    </Institucional>
  );
}
