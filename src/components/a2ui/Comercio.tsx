// #207 Comércio e custos do catálogo A2UI: CustoDetalhado (CostBreakdown), Produto (ProductCard) e Download
// (DownloadCard). SSR, sem JS. Preço sempre com a data da consulta; nenhum link de loja/afiliado vem da IA;
// download só de arquivo citado na fonte, com domínio e tipo escritos e rel="nofollow noopener noreferrer".
import { fmt } from '../../../scripts/quant.mjs';
import { comUnidade } from './Graficos';

type Block = Record<string, any>;
const dinheiro = (v: number, moeda: string) => `${moeda} ${v.toLocaleString('pt-BR', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })}`;

export function CustoDetalhado({ b }: { b: Block }) {
  const itens: Block[] = b.itens || [];
  const total = b.total ?? itens.reduce((n, i) => n + i.valor, 0);
  const pct = (v: number) => (v / total) * 100;
  return (
    <figure className="a2ui-block a2ui-grafico a2ui-custo">
      {b.titulo && <figcaption className="a2ui-title">{b.titulo}</figcaption>}
      <p className="a2ui-tendencia"><strong>{dinheiro(total, b.moeda)}</strong>{b.total ? ' no total' : ' (soma das partes citadas)'}{b.data ? `, valores de ${b.data}` : ''}</p>
      <div className="a2ui-pilha" aria-hidden="true">
        {itens.map((i, k) => <span key={k} className={`a2ui-pilha-${k % 6}${i.calculado ? ' a2ui-pilha-resto' : ''}`} style={{ width: `${pct(i.valor)}%` }} />)}
      </div>
      <table className="a2ui-custo-tabela">
        <caption className="sr-only">{b.titulo || 'Composição do custo'}</caption>
        <thead><tr><th scope="col">Parte</th><th scope="col">Valor</th><th scope="col">Do total</th></tr></thead>
        <tbody>
          {itens.map((i, k) => (
            <tr key={k}>
              <th scope="row"><span className={`a2ui-pilha-cor a2ui-pilha-${k % 6}${i.calculado ? ' a2ui-pilha-resto' : ''}`} aria-hidden="true" />{i.rotulo}</th>
              <td>{dinheiro(i.valor, b.moeda)}</td><td>{fmt(pct(i.valor))}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="a2ui-nota-fonte">Valores citados na notícia; percentuais{itens.some((i) => i.calculado) ? ' e a parte não detalhada' : ''} calculados pelo PopCrash.{b.fonte ? ` Fonte: ${b.fonte}.` : ''}</p>
    </figure>
  );
}

export function Produto({ b }: { b: Block }) {
  return (
    <section className="a2ui-block a2ui-produto" aria-label={b.titulo || b.nome}>
      {b.titulo && <h2 className="a2ui-title">{b.titulo}</h2>}
      <h3 className="a2ui-produto-nome">{b.nome}</h3>
      {typeof b.preco === 'number' && (
        <p className="a2ui-produto-preco">
          <strong>{dinheiro(b.preco, b.moeda)}</strong>
          <span>Preço citado em {b.data}{b.loja ? `, na ${b.loja}` : ''}. Pode ter mudado.</span>
        </p>
      )}
      {b.especificacoes?.length > 0 && <ul className="a2ui-produto-specs">{b.especificacoes.map((s: string, i: number) => <li key={i}>{s}</li>)}</ul>}
      <p className="a2ui-nota-fonte">Dados da notícia. O PopCrash não vende o produto nem usa link de afiliado neste bloco.</p>
    </section>
  );
}

export function Download({ b }: { b: Block }) {
  return (
    <section className="a2ui-block a2ui-download" aria-label={b.titulo || 'Download'}>
      {b.titulo && <h2 className="a2ui-title">{b.titulo}</h2>}
      <p className="a2ui-download-arquivo">
        <span className="a2ui-download-tipo">{b.tipo}</span>
        <strong>{b.arquivo}</strong>
        {b.tamanho && <span> · {b.tamanho}</span>}
      </p>
      <a className="a2ui-download-link" href={b.url} rel="nofollow noopener noreferrer" target="_blank">
        Baixar em {b.host}<span className="sr-only"> (abre em nova aba)</span>
      </a>
      <p className="a2ui-nota-fonte">Arquivo oficial{b.editor ? ` de ${b.editor}` : ''} citado na notícia, hospedado em {b.host}. O PopCrash não hospeda nem altera o arquivo.</p>
    </section>
  );
}
