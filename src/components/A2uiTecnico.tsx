// Renderizadores SSR dos blocos técnicos (#203; contrato em docs/a2ui-composicao.md seção 13). Tudo no HTML do servidor,
// legível sem JS; interação só nas ilhas de A2uiTecnicoInterativo (passo a passo, reprodução do terminal, distância).
// Código e comandos são texto (React escapa): nada roda. Números derivados (PPI, área, livre, resultado) vêm do código.
import { FormulaMath } from './A2uiMath';
import { Callout } from './a2ui/ui';
import { CodigoPassos, TerminalReplay, TelasDistancia } from './A2uiTecnicoInterativo';
import { ESPACOS, LOCUS, areaRelativa } from '../../scripts/a2ui-tecnico.mjs';

type Block = Record<string, any>;
const num = (n: number, d = 2) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: d });
// Nome estável (SSR e hidratação iguais) para ids de rádio/checkbox.
const hash = (t: string) => { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };

// ---------- Codigo: bloco, abas (rádios + CSS, mesmo DS das Abas), diff e passo a passo ----------
function Linhas({ codigo, linguagem, destaque }: { codigo: string; linguagem?: string; destaque?: Set<number> }) {
  return (
    <pre className="a2ui-codigo-pre" tabIndex={0} aria-label={`Código${linguagem ? ` em ${linguagem}` : ''}`}>
      <code className={linguagem ? `language-${linguagem}` : undefined}>
        {codigo.split('\n').map((l, i) => <span key={i} className={`a2ui-codigo-linha${destaque?.has(i + 1) ? ' a2ui-codigo-marca' : ''}`} data-linha={i + 1}>{l || ' '}{'\n'}</span>)}
      </code>
    </pre>
  );
}
const rotuloArq = (a: Block, i: number) => a.nome || a.linguagem || `Trecho ${i + 1}`;
export function Codigo({ b }: { b: Block }) {
  const arquivos: Block[] = Array.isArray(b.arquivos) ? b.arquivos : [];
  if (!arquivos.length) return <></>;
  const aviso = <Callout>Código como aparece na notícia; o site só exibe, nada é executado.</Callout>;
  if (b.modo === 'diff' && Array.isArray(b.diff)) {
    const sinal: Record<string, string> = { add: '+', del: '−', igual: ' ' };
    const nome: Record<string, string> = { add: 'linha incluída', del: 'linha removida', igual: '' };
    return (
      <figure className="a2ui-block a2ui-codigo">
        <figcaption className="a2ui-title">{b.titulo}</figcaption>
        <p className="a2ui-codigo-legenda"><span className="a2ui-diff-del">− {rotuloArq(arquivos[0], 0)}</span> <span className="a2ui-diff-add">+ {rotuloArq(arquivos[1], 1)}</span></p>
        <pre className="a2ui-codigo-pre a2ui-codigo-diff" tabIndex={0} aria-label="Diferenças entre as versões">
          <code>
            {b.diff.map((d: Block, i: number) => {
              const Tag = d.tipo === 'add' ? 'ins' : d.tipo === 'del' ? 'del' : 'span';
              return <Tag key={i} className={`a2ui-codigo-linha a2ui-diff-${d.tipo}`}>{nome[d.tipo] && <span className="sr-only">{nome[d.tipo]}: </span>}<span aria-hidden="true">{sinal[d.tipo]} </span>{d.texto || ' '}{'\n'}</Tag>;
            })}
          </code>
        </pre>
        {aviso}
      </figure>
    );
  }
  if (b.modo === 'abas' && arquivos.length > 1) {
    const nome = `cod-${hash(JSON.stringify(arquivos))}`;
    return (
      <section className="a2ui-block a2ui-codigo a2ui-abas" aria-label={b.titulo}>
        <h2 className="a2ui-title">{b.titulo}</h2>
        {arquivos.map((_, i) => <input key={i} type="radio" className="a2ui-aba-radio" name={nome} id={`${nome}-${i}`} defaultChecked={i === 0} aria-controls={`${nome}-p${i}`} />)}
        <div className="a2ui-abas-rotulos">{arquivos.map((a, i) => <label key={i} htmlFor={`${nome}-${i}`}>{rotuloArq(a, i)}</label>)}</div>
        <div className="a2ui-abas-paineis">
          {arquivos.map((a, i) => <div key={i} className="a2ui-aba-painel" id={`${nome}-p${i}`}><Linhas codigo={a.codigo} linguagem={a.linguagem} /></div>)}
        </div>
        {aviso}
      </section>
    );
  }
  if (b.modo === 'passos' && Array.isArray(b.passos)) {
    return (
      <section className="a2ui-block a2ui-codigo" aria-label={b.titulo}>
        <h2 className="a2ui-title">{b.titulo}</h2>
        <CodigoPassos codigo={arquivos[0].codigo} linguagem={arquivos[0].linguagem} passos={b.passos} />
        {aviso}
      </section>
    );
  }
  return (
    <figure className="a2ui-block a2ui-codigo">
      <figcaption className="a2ui-title">{b.titulo}{arquivos[0].nome ? <span className="a2ui-codigo-arquivo"> · {arquivos[0].nome}</span> : null}</figcaption>
      <Linhas codigo={arquivos[0].codigo} linguagem={arquivos[0].linguagem} />
      {aviso}
    </figure>
  );
}
export { Linhas as CodigoLinhas };

// ---------- Terminal: sessão citada; reprodução opcional (respeita movimento reduzido) ----------
// Defesa em profundidade: o validador já confere cada linha na fonte e tira caracteres de controle; aqui o render
// aceita só string, tira controle/ANSI de novo e corta o tamanho. O React escapa o texto (nunca vira HTML).
const CONTROLE = /[\u0000-\u0008\u000b-\u001f\u007f]|\u001b\[[0-9;]*[A-Za-z]/g;
const linhaTerminal = (l: unknown) => {
  const o = (l && typeof l === 'object' ? l : {}) as { tipo?: unknown; texto?: unknown };
  const texto = typeof o.texto === 'string' ? o.texto.replace(CONTROLE, '').slice(0, 200) : '';
  return { tipo: o.tipo === 'saida' ? 'saida' as const : 'comando' as const, texto };
};

export function Terminal({ b }: { b: Block }) {
  const comandos = (Array.isArray(b.comandos) ? b.comandos : []).slice(0, 12).map(linhaTerminal).filter((l) => l.texto);
  return (
    <section className="a2ui-block a2ui-terminal" aria-label={b.titulo}>
      <h2 className="a2ui-title">{b.titulo}</h2>
      <TerminalReplay comandos={comandos} />
      <Callout>Simulação com os comandos citados na notícia: nada é executado no seu aparelho.</Callout>
    </section>
  );
}

// ---------- Formula: conta verificável (valores citados, resultado do código) ----------
export function Formula({ b }: { b: Block }) {
  const vars: Block[] = Array.isArray(b.variaveis) ? b.variaveis : [];
  const r = b.resultado || {};
  const resultado = `${num(r.valor, 4)}${r.unidade ? ` ${r.unidade}` : ''}`;
  return (
    <figure className="a2ui-block a2ui-formula">
      <figcaption className="a2ui-title">{b.titulo}</figcaption>
      <FormulaMath expressao={b.expressao} ids={vars.map((v) => v.id)} valores={Object.fromEntries(vars.map((v) => [v.id, v.valor]))} resultado={num(r.valor, 4)} />
      <dl className="a2ui-sim-const">
        {vars.map((v) => <div key={v.id}><dt><code>{v.id}</code> {v.rotulo}</dt><dd>{num(v.valor, 4)}{v.unidade ? ` ${v.unidade}` : ''}</dd></div>)}
      </dl>
      <p className="a2ui-sim-resultado">{r.rotulo}: <strong>{resultado}</strong></p>
      <Callout>{r.confere ? 'Conta feita pelo PopCrash com os valores da notícia; o resultado bate com o número citado.' : 'Conta feita pelo PopCrash com os valores citados na notícia.'}</Callout>
    </figure>
  );
}

// ---------- Telas: desenho em escala (DevicePreview), densidade e lupa de pixels (PixelDensitySimulator) ----------
export function Telas({ b }: { b: Block }) {
  const itens: Block[] = Array.isArray(b.itens) ? b.itens : [];
  const maior = Math.max(...itens.map((i) => i.longoCm), 1);
  const W = 120;
  const H = 150;
  const gap = 24;
  const largura = itens.length * W + (itens.length - 1) * gap;
  return (
    <figure className="a2ui-block a2ui-telas">
      <figcaption className="a2ui-title">{b.titulo}</figcaption>
      <svg className="a2ui-telas-escala" style={{ maxWidth: `${Math.round(largura * 1.4)}px` }} viewBox={`0 0 ${largura} ${H + 34}`} role="img" aria-label={`Telas em escala: ${itens.map((i) => `${i.nome}, ${num(i.longoCm, 1)} por ${num(i.curtoCm, 1)} cm`).join('; ')}`}>
        {itens.map((i, k) => {
          const h = (i.longoCm / maior) * H;
          const w = (i.curtoCm / maior) * H;
          const x = k * (W + gap) + (W - w) / 2;
          return (
            <g key={k}>
              <rect x={x} y={H - h} width={w} height={h} rx={Math.min(10, w / 8)} className="a2ui-telas-aparelho" />
              <text x={k * (W + gap) + W / 2} y={H + 16} textAnchor="middle" className="a2ui-telas-rotulo">{i.nome.length > 18 ? `${i.nome.slice(0, 17)}…` : i.nome}</text>
              <text x={k * (W + gap) + W / 2} y={H + 30} textAnchor="middle" className="a2ui-telas-sub">{num(i.polegadas, 1)}″ · {i.proporcao}</text>
            </g>
          );
        })}
      </svg>
      <div className="a2ui-telas-lupas" aria-hidden="true">
        {itens.map((i, k) => {
          // 1 mm de tela ampliado para 96 px: cada quadrado é um pixel físico.
          const porMm = i.ppi / 25.4;
          const passo = 96 / porMm;
          const id = `px-${hash(`${i.nome}${k}`)}`;
          return (
            <figure key={k} className="a2ui-telas-lupa">
              <svg viewBox="0 0 96 96" width="96" height="96"><defs><pattern id={id} width={passo} height={passo} patternUnits="userSpaceOnUse"><rect width={passo} height={passo} className="a2ui-telas-px" /><path d={`M ${passo} 0 L 0 0 0 ${passo}`} className="a2ui-telas-grade" /></pattern></defs><rect width="96" height="96" fill={`url(#${id})`} /></svg>
              <figcaption>{num(porMm, 1)} pixels por mm</figcaption>
            </figure>
          );
        })}
      </div>
      <TelasDistancia itens={itens.map((i) => ({ nome: i.nome, ppi: i.ppi, polegadas: i.polegadas, largura: i.largura, altura: i.altura, longoCm: i.longoCm, curtoCm: i.curtoCm, proporcao: i.proporcao }))} ligacao={b.ligacoes?.distancia} />
      <Callout>Diagonal e resolução da notícia; densidade (PPI), proporção, tamanho e pixels por grau calculados pelo PopCrash. Referência: visão 20/20 separa cerca de 60 pixels por grau.</Callout>
    </figure>
  );
}

// ---------- Gamut: diagrama CIE 1931 com os espaços citados; liga/desliga sem JS (checkbox + :has) ----------
const GX = (x: number) => 10 + x * 300;
const GY = (y: number) => 260 - y * 300;
const pontos = (ps: number[][]) => ps.map(([x, y]) => `${GX(x).toFixed(1)},${GY(y).toFixed(1)}`).join(' ');
const CLASSE: Record<string, string> = { sRGB: 'srgb', 'DCI-P3': 'p3', 'Adobe RGB': 'adobe', 'Rec. 2020': 'rec2020' };
export function Gamut({ b }: { b: Block }) {
  const itens: Block[] = Array.isArray(b.itens) ? b.itens : [];
  const espacos = [...new Set(['sRGB', ...itens.map((i) => i.espaco)])].filter((e) => ESPACOS[e as keyof typeof ESPACOS]);
  const nome = `gam-${hash(JSON.stringify(itens))}`;
  return (
    <figure className="a2ui-block a2ui-gamut">
      <figcaption className="a2ui-title">{b.titulo}</figcaption>
      <div className="a2ui-gamut-corpo">
        <fieldset className="a2ui-gamut-chaves">
          <legend>Mostrar no diagrama</legend>
          {espacos.map((e) => (
            <label key={e} className={`a2ui-gamut-chave a2ui-gamut-${CLASSE[e]}`}>
              <input type="checkbox" id={`${nome}-${CLASSE[e]}`} defaultChecked data-espaco={CLASSE[e]} /> {e}
              <span className="a2ui-gamut-area">{num(areaRelativa(e) ?? 1)}× a área do sRGB</span>
            </label>
          ))}
        </fieldset>
        <svg className="a2ui-gamut-svg" viewBox="-6 -16 270 300" role="img" aria-label={`Diagrama de cromaticidade CIE 1931 com ${espacos.join(', ')}`}>
          <polygon points={pontos(LOCUS)} className="a2ui-gamut-locus" />
          {espacos.map((e) => <polygon key={e} points={pontos(ESPACOS[e as keyof typeof ESPACOS].primarias)} className={`a2ui-gamut-tri a2ui-gamut-${CLASSE[e]}`} />)}
          <text x={GX(0.08)} y={GY(0.86)} className="a2ui-telas-sub">verde</text>
          <text x={GX(0.66)} y={GY(0.36)} className="a2ui-telas-sub">vermelho</text>
          <text x={GX(0.15)} y={GY(0.0) + 10} className="a2ui-telas-sub">azul</text>
        </svg>
      </div>
      <table className="a2ui-tabela-mini">
        <caption className="sr-only">Cobertura de cada espaço de cor citada na notícia</caption>
        <thead><tr><th scope="col">Tela</th><th scope="col">Espaço de cor</th><th scope="col">Cobertura</th></tr></thead>
        <tbody>{itens.map((i, k) => <tr key={k}><td>{i.produto || '—'}</td><td>{i.espaco}</td><td>{num(i.cobertura, 1)}%</td></tr>)}</tbody>
      </table>
      <Callout>Cobertura citada na notícia. Triângulos com as primárias oficiais de cada padrão; o contorno é o limite das cores visíveis (CIE 1931).</Callout>
    </figure>
  );
}

// ---------- Memoria: barra empilhada com o livre calculado ----------
export function Memoria({ b }: { b: Block }) {
  const partes: Block[] = Array.isArray(b.partes) ? b.partes : [];
  const u = b.unidade || '';
  return (
    <figure className="a2ui-block a2ui-memoria">
      <figcaption className="a2ui-title">{b.titulo}</figcaption>
      <p className="a2ui-memoria-total">{b.total?.rotulo}: <strong>{num(b.total?.valor)} {u}</strong></p>
      <div className="a2ui-memoria-barra" role="img" aria-label={[...partes.map((p) => `${p.rotulo} ${num(p.valor)} ${u}`), `livre ${num(b.livre)} ${u}`].join(', ')}>
        {partes.map((p, i) => <span key={i} className={`a2ui-memoria-parte a2ui-memoria-c${i % 4}`} style={{ width: `${p.pct}%` }} />)}
        {b.livre > 0 && <span className="a2ui-memoria-parte a2ui-memoria-livre" style={{ width: `${b.livrePct}%` }} />}
      </div>
      <ul className="a2ui-memoria-legenda">
        {partes.map((p, i) => <li key={i}><span className={`a2ui-memoria-cor a2ui-memoria-c${i % 4}`} aria-hidden="true" />{p.rotulo}: <strong>{num(p.valor)} {u}</strong> ({num(p.pct, 1)}%)</li>)}
        <li><span className="a2ui-memoria-cor a2ui-memoria-livre" aria-hidden="true" />Sobra (calculado): <strong>{num(b.livre)} {u}</strong> ({num(b.livrePct, 1)}%)</li>
      </ul>
    </figure>
  );
}

// ---------- Tokens: divisão citada ou ilustrativa (dito em texto) ----------
export function Tokens({ b }: { b: Block }) {
  const tokens: string[] = Array.isArray(b.tokens) ? b.tokens : [];
  return (
    <figure className="a2ui-block a2ui-tokens">
      <figcaption className="a2ui-title">{b.titulo}</figcaption>
      <p className="a2ui-tokens-texto">“{b.texto}”</p>
      <ol className="a2ui-tokens-lista" aria-label={`${tokens.length} pedaços`}>
        {tokens.map((t, i) => <li key={i} className={`a2ui-token a2ui-token-${i % 3}`}>{t}</li>)}
      </ol>
      <Callout>
        {b.real ? `Divisão em ${tokens.length} tokens como a notícia mostra${b.modelo ? ` para o ${b.modelo}` : ''}.` : `Divisão ilustrativa em ${tokens.length} pedaços (palavras e pontuação): não é o tokenizador${b.modelo ? ` do ${b.modelo}` : ' do modelo'}, que costuma quebrar palavras longas em partes menores.`}
        {b.janela ? ` Janela de contexto citada: ${num(b.janela, 0)} tokens.` : ''}
      </Callout>
    </figure>
  );
}

// ---------- Especificacoes: grupos em <details> (teclado nativo, sem JS) ----------
export function Especificacoes({ b }: { b: Block }) {
  const grupos: Block[] = Array.isArray(b.grupos) ? b.grupos : [];
  return (
    <section className="a2ui-block a2ui-specs" aria-label={b.titulo}>
      <h2 className="a2ui-title">{b.titulo}{b.produto ? <span className="a2ui-codigo-arquivo"> · {b.produto}</span> : null}</h2>
      {grupos.map((g, i) => (
        <details key={i} className="a2ui-specs-grupo" open={i < 2}>
          <summary>{g.nome} <span className="a2ui-specs-conta">({g.itens.length})</span></summary>
          <dl>{g.itens.map((it: Block, k: number) => <div key={k}><dt>{it.rotulo}</dt><dd>{it.valor}</dd></div>)}</dl>
        </details>
      ))}
    </section>
  );
}
