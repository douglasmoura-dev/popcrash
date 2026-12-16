import type { Metadata } from 'next';
import Link from 'next/link';
import { Institucional } from '@/components/Institucional';
import { CONTACT_EMAIL } from '@/lib/seo';

const DESC = 'Regras de uso do site PopCrash: conteúdo, direitos, links externos e responsabilidade.';
export const metadata: Metadata = { title: 'Termos de uso', description: DESC, alternates: { canonical: '/termos' } };

export default function Termos() {
  return (
    <Institucional path="/termos" titulo="Termos de uso" descricao={DESC}>
      <p>Ao usar o PopCrash você concorda com estes termos. Eles podem mudar; a versão em vigor é sempre a desta página.</p>
      <h2>Conteúdo</h2>
      <p>
        As matérias são informativas e produzidas conforme a nossa <Link href="/politica-editorial">política editorial</Link>.
        Trabalhamos para que sejam corretas, mas informações de terceiros (datas de lançamento, preços, elencos) podem mudar
        depois da publicação. Se encontrar um erro, avise em <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
      <h2>Direitos</h2>
      <p>
        Os textos do PopCrash podem ser citados em trechos curtos com link para a matéria original. Reproduzir a matéria
        inteira exige autorização. Imagens, marcas e trailers pertencem aos seus donos e aparecem com crédito; para pedir
        remoção ou correção de crédito, escreva para o e-mail acima.
      </p>
      <h2>Links e conteúdo de terceiros</h2>
      <p>
        As matérias linkam fontes e incorporam conteúdo de outros sites (como vídeos e posts). Não controlamos esses sites
        e não respondemos pelo que eles publicam ou coletam.
      </p>
      <h2>Uso do site</h2>
      <p>
        Não é permitido usar o site para atividades ilegais, sobrecarregá-lo de propósito ou tentar burlar seus limites de
        acesso. A newsletter pode ser cancelada a qualquer momento pelo link em cada e-mail. Como tratamos dados está na{' '}
        <Link href="/privacidade">política de privacidade</Link>.
      </p>
      <h2>Contato</h2>
      <p>
        Dúvidas sobre estes termos: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
    </Institucional>
  );
}
