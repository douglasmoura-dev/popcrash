import type { Metadata } from 'next';
import Link from 'next/link';
import { Institucional } from '@/components/Institucional';
import { AUTHOR, CONTACT_EMAIL, EDITOR } from '@/lib/seo';

const DESC = 'Como o PopCrash produz, revisa e corrige as matérias, e como identifica publicidade.';
export const metadata: Metadata = { title: 'Política editorial', description: DESC, alternates: { canonical: '/politica-editorial' } };

export default function PoliticaEditorial() {
  return (
    <Institucional path="/politica-editorial" titulo="Política editorial" descricao={DESC}>
      <h2>Como as matérias são feitas</h2>
      <p>
        As notícias são apuradas e escritas pela <Link href={AUTHOR.path}>{AUTHOR.name}</Link> com ajuda de
        inteligência artificial, sempre a partir de fontes públicas: anúncios oficiais, comunicados e veículos de imprensa.
        Não copiamos texto de outros sites. Cada matéria abre com um bloco “Em resumo” e termina com a fonte original,
        citada e linkada.
      </p>
      <h2>Responsável editorial</h2>
      <p>
        O editor responsável pelo PopCrash é <Link href={EDITOR.path}>{EDITOR.name}</Link>, fundador do site. Ele responde
        pelo que é publicado, aprova as matérias e decide as correções.
      </p>
      <h2>Checagem e revisão</h2>
      <p>
        Antes de ir ao ar, cada matéria passa por uma checagem automática de fatos, datas, imagem e crédito. Depois, entra
        como rascunho e só é publicada depois da aprovação do editor responsável.
      </p>
      <h2>Imagens</h2>
      <p>
        Usamos imagens de fontes oficiais (divulgação de estúdios, lojas e fabricantes) ou de acervos livres, sempre com
        crédito e licença indicados na matéria.
      </p>
      <h2>Correções e atualizações</h2>
      <p>
        Se uma matéria tiver erro, corrigimos o texto e a data de atualização aparece no topo da matéria, ao lado da data
        de publicação. Para apontar um erro, escreva para <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
      <h2>Publicidade</h2>
      <p>
        Hoje o PopCrash não publica anúncios nem conteúdo patrocinado. Se isso mudar, todo conteúdo pago será identificado
        como publicidade, separado do editorial.
      </p>
    </Institucional>
  );
}
