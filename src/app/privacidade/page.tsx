import type { Metadata } from 'next';
import { Institucional } from '@/components/Institucional';
import { CONTACT_EMAIL } from '@/lib/seo';

const DESC = 'Quais dados o PopCrash coleta, para quê e como pedir a remoção.';
export const metadata: Metadata = { title: 'Privacidade', description: DESC, alternates: { canonical: '/privacidade' } };

// Só o que o código do site faz de fato (conferido no repositório em 21/12/2026).
export default function Privacidade() {
  return (
    <Institucional path="/privacidade" titulo="Política de privacidade" descricao={DESC}>
      <p>Ler o PopCrash não exige cadastro. O site não tem anúncios.</p>
      <h2>O que coletamos</h2>
      <ul>
        <li>
          <strong>Newsletter:</strong> se você se inscrever, guardamos seu e-mail no serviço de envio (Resend) só para
          mandar a newsletter. Todo e-mail tem link para cancelar a inscrição.
        </li>
        <li>
          <strong>Enquetes:</strong> ao votar, guardamos um código que não pode ser revertido (gerado a partir do IP e do
          navegador), só para evitar voto repetido. Não guardamos o IP.
        </li>
        <li>
          <strong>Estatísticas de visita:</strong> usamos o Google Analytics, que grava cookies no seu navegador, e o Web
          Analytics da Vercel, que não usa cookies. Eles mostram quais páginas são lidas, de onde vêm as visitas, o país e o
          tipo de aparelho.
        </li>
        <li>
          <strong>Limite de acesso:</strong> para barrar abuso, o servidor conta acessos por IP por alguns minutos, só na
          memória, sem gravar.
        </li>
        <li>
          <strong>No seu navegador:</strong> alguns blocos interativos (como listas de marcar) salvam o que você marcou no
          próprio navegador (localStorage). Isso não é enviado para nós.
        </li>
        <li>
          <strong>Hospedagem:</strong> o site roda na Vercel, que registra dados técnicos de acesso (como IP e navegador)
          para operar e proteger o serviço.
        </li>
      </ul>
      <h2>Seus pedidos</h2>
      <p>
        Para tirar seu e-mail da newsletter ou pedir informações sobre seus dados, escreva para{' '}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
    </Institucional>
  );
}
