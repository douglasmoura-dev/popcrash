import { splitContent } from '../../scripts/a2ui.mjs';

// Renderer do catálogo A2UI do PopCrash (https://popcrash.com.br/a2ui/catalog/v1).
// Renderiza no servidor, com HTML semântico e só com o DS (classes .a2ui-*): bom para SEO e sem JS no cliente.
// Cada bloco já chega validado por splitContent: só componentes do catálogo e texto puro.

type Block = Record<string, any>;

export { splitContent };

function FichaJogo({ b }: { b: Block }) {
  const rows: [string, string | undefined][] = [
    ['Plataformas', b.plataformas?.join(', ')],
    ['Lançamento', b.lancamento],
    ['Desenvolvedora', b.desenvolvedora],
    ['Publicadora', b.publicadora],
    ['Gênero', b.genero],
  ];
  return (
    <aside className="a2ui-block a2ui-ficha" aria-label={`Ficha de ${b.nome}`}>
      <p className="a2ui-kicker">Ficha do jogo</p>
      <h2 className="a2ui-title">{b.nome}</h2>
      <dl>
        {rows.filter(([, v]) => v).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}

function Trailer({ b }: { b: Block }) {
  const url = `https://www.youtube.com/watch?v=${b.videoId}`;
  return (
    <figure className="a2ui-block a2ui-trailer">
      <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Assistir: ${b.titulo}`}>
        <img src={`https://i.ytimg.com/vi/${b.videoId}/hqdefault.jpg`} alt={b.titulo} loading="lazy" width={480} height={360} />
        <span className="a2ui-play" aria-hidden="true">▶</span>
      </a>
      <figcaption>{b.titulo} · YouTube</figcaption>
    </figure>
  );
}

function Comparacao({ b }: { b: Block }) {
  return (
    <section className="a2ui-block a2ui-comparacao">
      {b.titulo && <h2 className="a2ui-title">{b.titulo}</h2>}
      <div className="a2ui-cols">
        {[b.esquerda, b.direita].map((lado: Block, i: number) => (
          <div key={i}>
            <h3>{lado.rotulo}</h3>
            <ul>
              {lado.itens.map((t: string, j: number) => <li key={j}>{t}</li>)}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function Destaques({ b }: { b: Block }) {
  return (
    <section className="a2ui-block a2ui-destaques">
      <h2 className="a2ui-title">{b.titulo}</h2>
      <ul>
        {b.itens.map((t: string, i: number) => <li key={i}>{t}</li>)}
      </ul>
    </section>
  );
}

function Numeros({ b }: { b: Block }) {
  return (
    <section className="a2ui-block a2ui-numeros" aria-label="Números">
      {b.itens.map((n: Block, i: number) => (
        <div key={i}>
          <strong>{n.valor}</strong>
          <span>{n.rotulo}</span>
        </div>
      ))}
    </section>
  );
}

const CATALOG: Record<string, (p: { b: Block }) => JSX.Element> = { FichaJogo, Trailer, Comparacao, Destaques, Numeros };

export function A2uiBlocks({ blocks }: { blocks: Block[] }) {
  if (!blocks.length) return null;
  return (
    <div className="a2ui">
      {blocks.map((b, i) => {
        const C = CATALOG[b.component];
        return C ? <C key={i} b={b} /> : null;
      })}
    </div>
  );
}
