import { layoutCircular, RELACOES } from '../../../scripts/grafos.mjs';

// Grafo em SVG (#204, NetworkGraph): usado pelo Diagrama "rede" e pelo Personagens com 3+ relações.
// SSR puro, layout determinístico (sem CLS, sem JS). O SVG é decorativo para quem lê a lista: a alternativa textual
// (quem liga a quem e como) vem sempre logo depois, no HTML. O tipo de relação aparece no traço E no texto da aresta.
export type No = { id: string; rotulo: string };
export type Aresta = { de: string; para: string; rotulo?: string; tipo?: string };

// Duas formas do mesmo grafo: paisagem (desktop) e retrato (celular), trocadas por CSS; o texto fica legível nas duas.
const FORMAS = {
  largo: { w: 640, h: 360, rx: 240, ry: 128, max: 18 },
  estreito: { w: 360, h: 500, rx: 112, ry: 196, max: 14 },
} as const;
type Forma = keyof typeof FORMAS;
const curto = (t: string, n = 18) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
const largura = (t: string, n: number) => Math.min(16 + n * 7.4, 16 + curto(t, n).length * 7.4);

export const rotuloRelacao = (k: Aresta) => k.rotulo || (k.tipo && (RELACOES as Record<string, { rotulo: string }>)[k.tipo]?.rotulo) || '';

export function GrafoSvg(props: { nos: No[]; arestas: Aresta[]; titulo: string }) {
  // Sem nós ou sem ligações não há grafo: a lista em texto do bloco basta.
  if (!props.nos?.length || !props.arestas?.length) return null;
  return <>{(Object.keys(FORMAS) as Forma[]).map((f) => <GrafoForma key={f} forma={f} {...props} />)}</>;
}

function GrafoForma({ nos, arestas, titulo, forma }: { nos: No[]; arestas: Aresta[]; titulo: string; forma: Forma }) {
  const { w: W, h: H, rx, ry, max } = FORMAS[forma];
  const pos = layoutCircular(nos.map((n) => n.id), { w: W, h: H, rx, ry });
  const tipos = [...new Set(arestas.map((k) => k.tipo).filter(Boolean))] as string[];
  // id do marcador único por grafo (dois grafos na mesma página não repetem id).
  const seta = `a2ui-seta-${forma}-${[...nos.map((n) => n.id).join('|')].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7).toString(36)}`;
  return (
    <svg className={`a2ui-grafo a2ui-grafo-${forma}`} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${titulo}: ${nos.length} itens e ${arestas.length} ligações (lista abaixo)`}>
      <defs>
        <marker id={seta} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" className="a2ui-grafo-ponta" />
        </marker>
      </defs>
      {arestas.map((k, i) => {
        const a = pos[k.de];
        const b = pos[k.para];
        if (!a || !b) return null;
        // Encurta a linha para a ponta não entrar no rótulo do nó.
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const corte = 22;
        const x2 = Math.round(b.x - (dx / len) * corte);
        const y2 = Math.round(b.y - (dy / len) * corte);
        const r = rotuloRelacao(k);
        return (
          <g key={i} className={`a2ui-grafo-aresta${k.tipo ? ` a2ui-rel-${k.tipo}` : ''}`}>
            <line x1={a.x} y1={a.y} x2={x2} y2={y2} markerEnd={`url(#${seta})`} />
            {r && <text x={Math.round((a.x + b.x) / 2)} y={Math.round((a.y + b.y) / 2) - 4} textAnchor="middle">{curto(r, 16)}</text>}
          </g>
        );
      })}
      {nos.map((n) => {
        const p = pos[n.id];
        const w = largura(n.rotulo, max);
        return (
          <g key={n.id} className="a2ui-grafo-no">
            <title>{n.rotulo}</title>
            <rect x={Math.round(p.x - w / 2)} y={p.y - 15} width={Math.round(w)} height={30} rx={6} />
            <text x={p.x} y={p.y + 5} textAnchor="middle">{curto(n.rotulo, max)}</text>
          </g>
        );
      })}
      {tipos.length > 0 && (
        <g className="a2ui-grafo-legenda" aria-hidden="true">
          {tipos.map((t, i) => (
            <g key={t} className={`a2ui-grafo-aresta a2ui-rel-${t}`} transform={`translate(${8 + (i % 3) * 118} ${H - 10 - Math.floor(i / 3) * 18})`}>
              <line x1={0} y1={-4} x2={26} y2={-4} />
              <text x={32} y={0}>{(RELACOES as Record<string, { rotulo: string }>)[t]?.rotulo}</text>
            </g>
          ))}
        </g>
      )}
    </svg>
  );
}
