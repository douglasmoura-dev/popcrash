import type { ReactNode } from 'react';
import { renderContent } from '@/lib/render';
import { sectionId } from '@/lib/article-body';
import type { TermLink } from '@/lib/tags';
import { renderBlock } from './A2uiBlocks';

// Matéria generativa (#96): o documento inteiro em HTML semântico no servidor.
// Cada seção é um <section> com papel narrativo (data-papel, usado pelos layouts da #94) e <h2> quando tem título.
// Texto passa pelo mesmo renderContent do legado (só tags simples, sem HTML cru); blocos A2UI usam o catálogo
// (interação só nos componentes de A2uiInteractive, hidratados à parte). Sem JS, todo o conteúdo continua legível.
type Bloco = Record<string, any>;
type Secao = { papel: string; titulo?: string; blocos: Bloco[] };
type Doc = { intencao: string; secoes: Secao[] };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
// HTML simples do bloco de texto (o inline do documento já foi validado; renderContent limpa de novo).
function textHtml(b: Bloco): string | null {
  if (b.tipo === 'texto') return `<p>${b.html}</p>`;
  if (b.tipo === 'subtitulo') return `<h3>${esc(b.texto)}</h3>`;
  if (b.tipo === 'lista') { const t = b.ordenada ? 'ol' : 'ul'; return `<${t}>${b.itens.map((i: string) => `<li>${i}</li>`).join('')}</${t}>`; }
  return null;
}

function SecaoDoc({ s, i, links, used, slug }: { s: Secao; i: number; links: TermLink[]; used: Set<string>; slug?: string }) {
  const id = s.titulo ? sectionId(s.titulo, i) : undefined;
  const out: ReactNode[] = [];
  let run: string[] = [];
  const flush = () => {
    if (run.length) out.push(<div className="prose" key={`t${out.length}`}>{renderContent(run.join(''), links, used)}</div>);
    run = [];
  };
  s.blocos.forEach((b, j) => {
    const html = textHtml(b);
    if (html) return void run.push(html);
    flush();
    if (b.tipo === 'citacao') {
      out.push(
        <figure className="materia-citacao" key={`c${j}`}>
          <blockquote>{renderContent(`<p>${b.html}</p>`, links, used)}</blockquote>
          {b.autor && <figcaption>{b.autor}</figcaption>}
        </figure>,
      );
    } else if (b.tipo === 'nota') {
      out.push(<div className="prose materia-nota" key={`n${j}`}>{renderContent(`<p>${b.html}</p>`)}</div>);
    } else if (b.tipo === 'a2ui') {
      out.push(renderBlock(b.bloco, `b${j}`, false, slug));
    }
  });
  flush();
  return (
    <section className={`materia-secao materia-${s.papel}`} data-papel={s.papel} aria-labelledby={id}>
      {s.titulo && <h2 id={id} className="materia-secao-titulo">{s.titulo}</h2>}
      {out}
    </section>
  );
}

export function ArticleDoc({ doc, links = [], slug }: { doc: Doc; links?: TermLink[]; slug?: string }) {
  const used = new Set<string>();
  return (
    <div className={`materia-doc materia-${doc.intencao}`} data-intencao={doc.intencao}>
      {doc.secoes.map((s, i) => <SecaoDoc key={i} s={s} i={i} links={links} used={used} slug={slug} />)}
    </div>
  );
}
