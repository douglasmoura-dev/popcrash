'use client';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { sortRows, filterRows, step, FILTER_MIN_ROWS, type SortDir } from '../lib/interactive';

// Ilhas interativas dos blocos A2UI (#53). O primeiro render (servidor e cliente) é igual ao bloco estático:
// todo o conteúdo no HTML, indexável e legível sem JS. Os controles só aparecem depois da hidratação.
const useHydrated = () => {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(true), []);
  return on;
};

export function TabelaInterativa({ titulo, colunas, linhas }: { titulo?: string; colunas: string[]; linhas: string[][] }) {
  const on = useHydrated();
  const [sort, setSort] = useState<{ col: number; dir: SortDir } | null>(null);
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const f = filterRows(linhas, q);
    return sort ? sortRows(f, sort.col, sort.dir) : f;
  }, [linhas, q, sort]);
  const toggle = (col: number) => setSort((s) => (s?.col === col ? { col, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { col, dir: 'asc' }));
  const ariaSort = (i: number) => (sort?.col === i ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined);
  return (
    <figure className="a2ui-block a2ui-tabela">
      {titulo && <figcaption className="a2ui-title">{titulo}</figcaption>}
      {on && linhas.length >= FILTER_MIN_ROWS && (
        <label className="a2ui-filtro">
          <span>Filtrar</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Digite para filtrar" />
        </label>
      )}
      <div className="a2ui-scroll">
        <table>
          <thead>
            <tr>
              {colunas.map((c, i) => (
                <th key={i} scope="col" aria-sort={ariaSort(i)}>
                  {on ? (
                    <button type="button" className="a2ui-sort" onClick={() => toggle(i)}>
                      {c}<span aria-hidden="true">{sort?.col === i ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ' ↕'}</span>
                    </button>
                  ) : c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((l, i) => (
              <tr key={i}>{l.map((x, j) => (j === 0 ? <th key={j} scope="row">{x}</th> : <td key={j}>{x}</td>))}</tr>
            ))}
          </tbody>
        </table>
      </div>
      {on && q && <p className="a2ui-filtro-info" aria-live="polite">{rows.length} de {linhas.length} linhas</p>}
    </figure>
  );
}

export function CronologiaInterativa({ titulo, eventos }: { titulo: string; eventos: { data: string; texto: string }[] }) {
  const on = useHydrated();
  const [cur, setCur] = useState(0);
  const items = useRef<(HTMLLIElement | null)[]>([]);
  const go = (delta: number) => {
    const next = step(cur, delta, eventos.length);
    setCur(next);
    items.current[next]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); go(1); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); go(-1); }
  };
  return (
    <section className="a2ui-block a2ui-cronologia" aria-label={titulo}>
      <h2 className="a2ui-title">{titulo}</h2>
      {/* Todos os eventos ficam visíveis: a navegação só destaca um por vez. */}
      <ol tabIndex={on ? 0 : undefined} onKeyDown={on ? onKey : undefined}>
        {eventos.map((e, i) => (
          <li key={i} ref={(el) => { items.current[i] = el; }} aria-current={on && i === cur ? 'step' : undefined}>
            <time>{e.data}</time><span>{e.texto}</span>
          </li>
        ))}
      </ol>
      {on && eventos.length > 2 && (
        <div className="a2ui-nav">
          <button type="button" onClick={() => go(-1)} disabled={cur === 0} aria-label="Evento anterior">←</button>
          <span aria-live="polite">{cur + 1} de {eventos.length}</span>
          <button type="button" onClick={() => go(1)} disabled={cur === eventos.length - 1} aria-label="Próximo evento">→</button>
        </div>
      )}
    </section>
  );
}
