'use client';
import { useEffect, useRef, useState } from 'react';
import { useVar } from './A2uiEstado';
import { pixelsPorGrau, distanciaRetina, PPD_REFERENCIA } from '../../scripts/a2ui-tecnico.mjs';

// Ilhas dos blocos técnicos (#203). Primeiro render (servidor e cliente) = estado completo sem JS; os controles só
// ligam depois da hidratação e ocupam espaço reservado desde o SSR (sem CLS). Animação só com movimento permitido.
const useHydrated = () => {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(true), []);
  return on;
};
const semMovimento = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const num = (n: number, d = 1) => n.toLocaleString('pt-BR', { maximumFractionDigits: d });

// Codigo modo "passos" (CodeExecutionVisualizer sem execução): a explicação de cada linha, uma por vez, com a linha
// marcada no código. Sem JS: código inteiro + lista de passos com o número da linha.
type Passo = { linha: number; texto: string };
export function CodigoPassos({ codigo, linguagem, passos }: { codigo: string; linguagem?: string; passos: Passo[] }) {
  const on = useHydrated();
  const [i, setI] = useState(0);
  const [tocando, setTocando] = useState(false);
  useEffect(() => {
    if (!tocando) return;
    if (i >= passos.length - 1) { setTocando(false); return; }
    const t = setTimeout(() => setI((x) => Math.min(x + 1, passos.length - 1)), 2200);
    return () => clearTimeout(t);
  }, [tocando, i, passos.length]);
  const atual = on ? passos[i]?.linha : undefined;
  return (
    <div className="a2ui-codigo-passos">
      <pre className="a2ui-codigo-pre" tabIndex={0} aria-label={`Código${linguagem ? ` em ${linguagem}` : ''}`}>
        <code>{codigo.split('\n').map((l, k) => <span key={k} className={`a2ui-codigo-linha${atual === k + 1 ? ' a2ui-codigo-marca' : ''}`} data-linha={k + 1} aria-current={atual === k + 1 ? 'step' : undefined}>{l || ' '}{'\n'}</span>)}</code>
      </pre>
      <div className="a2ui-passos-ctrl">
        <button type="button" disabled={!on || i === 0} onClick={() => { setTocando(false); setI(i - 1); }}>Anterior</button>
        <span aria-live="polite">{on ? `Passo ${i + 1} de ${passos.length}` : `${passos.length} passos`}</span>
        <button type="button" disabled={!on || i >= passos.length - 1} onClick={() => { setTocando(false); setI(i + 1); }}>Próximo</button>
        {on && !semMovimento() && passos.length > 2 && <button type="button" onClick={() => { if (!tocando && i >= passos.length - 1) setI(0); setTocando(!tocando); }} aria-pressed={tocando}>{tocando ? 'Pausar' : 'Reproduzir'}</button>}
      </div>
      <ol className="a2ui-passos-lista">
        {passos.map((p, k) => <li key={k} className={on && k === i ? 'a2ui-passo-atual' : undefined} aria-current={on && k === i ? 'step' : undefined}><span className="a2ui-passo-linha">Linha {p.linha}</span> {p.texto}</li>)}
      </ol>
    </div>
  );
}

// Terminal: sessão completa no SSR. "Reproduzir" mostra uma linha por vez (as outras ficam invisíveis, sem mudar a
// altura); com movimento reduzido o botão não aparece. Nada é executado.
type Linha = { tipo: 'comando' | 'saida'; texto: string };
export function TerminalReplay({ comandos }: { comandos: Linha[] }) {
  const on = useHydrated();
  const [vistas, setVistas] = useState(comandos.length);
  const t = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => { if (t.current) clearInterval(t.current); }, []);
  const reproduzir = () => {
    if (t.current) clearInterval(t.current);
    setVistas(0);
    t.current = setInterval(() => setVistas((v) => {
      if (v + 1 >= comandos.length && t.current) clearInterval(t.current);
      return v + 1;
    }), 900);
  };
  return (
    <>
      <pre className="a2ui-terminal-tela" tabIndex={0} aria-label="Sessão de terminal">
        <code>
          {comandos.map((l, i) => (
            <span key={i} className={`a2ui-terminal-${l.tipo}${i >= vistas ? ' a2ui-terminal-oculta' : i === vistas - 1 && vistas < comandos.length ? ' a2ui-terminal-digitando' : ''}`}>
              {l.tipo === 'comando' && <span className="a2ui-terminal-prompt" aria-hidden="true">$ </span>}{l.texto}{'\n'}
            </span>
          ))}
        </code>
      </pre>
      <div className="a2ui-passos-ctrl">
        {on && !semMovimento() ? <button type="button" onClick={reproduzir}>Reproduzir a sessão</button> : <span className="a2ui-terminal-conta">{comandos.filter((l) => l.tipo === 'comando').length} comandos</span>}
      </div>
    </>
  );
}

// Telas: pixels por grau a uma distância de visão (padrão 30 cm, celular na mão). A distância pode vir de um Controle
// (runtime #208, ligacoes.distancia) ou do campo do próprio bloco depois da hidratação.
type Tela = { nome: string; ppi: number; polegadas: number; largura: number; altura: number; longoCm: number; curtoCm: number; proporcao: string };
const DIST_PADRAO = 30;
export function TelasDistancia({ itens, ligacao }: { itens: Tela[]; ligacao?: string }) {
  const on = useHydrated();
  const [local, setLocal] = useState(DIST_PADRAO);
  const global = useVar(ligacao);
  const dist = typeof global === 'number' ? Math.min(300, Math.max(10, global)) : local;
  const id = `dist-${itens.map((i) => i.ppi).join('-')}`;
  return (
    <>
      <div className="a2ui-telas-dist">
        <label htmlFor={id}>Distância dos olhos</label>
        {on && typeof global !== 'number'
          ? <><input id={id} type="range" min={10} max={300} step={5} value={local} onChange={(e) => setLocal(Number(e.target.value))} /><output htmlFor={id}>{dist} cm</output></>
          : <strong id={id}>{dist} cm</strong>}
      </div>
      <table className="a2ui-tabela-mini">
        <caption className="sr-only">Medidas de cada tela, calculadas a partir da diagonal e da resolução citadas</caption>
        <thead><tr><th scope="col">Tela</th><th scope="col">Resolução</th><th scope="col">Densidade</th><th scope="col">Tamanho</th></tr></thead>
        <tbody>
          {itens.map((i, k) => (
            <tr key={k}><th scope="row">{i.nome}</th><td>{i.largura} × {i.altura}</td><td>{i.ppi} PPI</td><td>{num(i.longoCm)} × {num(i.curtoCm)} cm ({num(i.polegadas)}″)</td></tr>
          ))}
        </tbody>
      </table>
      <ul className="a2ui-telas-veredito" aria-live="polite">
        {itens.map((i, k) => {
          const ppd = pixelsPorGrau(i.ppi, dist);
          return <li key={k}><strong>{i.nome}</strong> a {dist} cm: {ppd} pixels por grau, {ppd >= PPD_REFERENCIA ? 'pixels invisíveis' : `pixels visíveis (somem a partir de ${distanciaRetina(i.ppi)} cm)`}</li>;
        })}
      </ul>
    </>
  );
}
