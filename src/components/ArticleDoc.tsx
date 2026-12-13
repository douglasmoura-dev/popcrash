import { renderContent } from '@/lib/render';
import { sectionId } from '@/lib/article-body';
import type { TermLink } from '@/lib/tags';
import { renderBlock } from './A2uiBlocks';
import { layoutClasse, layoutSecao, resumoNoTopo } from '@/lib/article-layout';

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

function Outro({ b, links, used }: { b: Bloco; links: TermLink[]; used: Set<string> }) {
  if (b.tipo === 'citacao') {
    return (
      <figure className="materia-citacao">
        <blockquote>{renderContent(`<p>${b.html}</p>`, links, used)}</blockquote>
        {b.autor && <figcaption>{b.autor}</figcaption>}
      </figure>
    );
  }
  return b.tipo === 'nota' ? <div className="prose materia-nota">{renderContent(`<p>${b.html}</p>`)}</div> : null;
}

// Layout da seção pela gramática da #94 (src/lib/article-layout.ts).
function SecaoDoc({ s, i, links, used, slug }: { s: Secao; i: number; links: TermLink[]; used: Set<string>; slug?: string }) {
  const id = s.titulo ? sectionId(s.titulo, i) : undefined;
  const items = layoutSecao(s, i === 0).map((it, j) => {
    if (it.tipo === 'texto') {
      const html = it.blocos.map(textHtml).filter(Boolean).join('');
      return <div className={it.lede ? 'prose materia-lede' : 'prose'} key={j}>{renderContent(html, links, used)}</div>;
    }
    if (it.tipo === 'visual') return <div className={`materia-visual materia-${it.largura}`} key={j}>{renderBlock(it.bloco, 0, false, slug)}</div>;
    if (it.tipo === 'grupo') return <div className="materia-visual materia-grupo" key={j}>{it.blocos.map((b, k) => renderBlock(b, k, false, slug))}</div>;
    return <Outro b={it.bloco} links={links} used={used} key={j} />;
  });
  return (
    <section className={`materia-secao materia-${s.papel}`} data-papel={s.papel} aria-labelledby={id}>
      {s.titulo && <h2 id={id} className="materia-secao-titulo">{s.titulo}</h2>}
      {items}
    </section>
  );
}

export function ArticleDoc({ doc, links = [], slug }: { doc: Doc; links?: TermLink[]; slug?: string }) {
  const used = new Set<string>();
  return (
    <div className={`materia-doc materia-${doc.intencao} ${layoutClasse(doc.intencao)}`} data-intencao={doc.intencao}>
      {resumoNoTopo(doc.secoes).map((s, i) => <SecaoDoc key={i} s={s} i={i} links={links} used={used} slug={slug} />)}
    </div>
  );
}
