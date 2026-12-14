'use client';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { sortRows, filterRows, recFilters, TIERS, encodeTiers, decodeTiers, filterRecs, type Rec, step, quizScore, FILTER_MIN_ROWS, type SortDir } from '../lib/interactive';
import { percentages } from '../lib/poll-key';
import { daysUntil } from '../../scripts/datas.mjs';
import { parseFormula, evalFormula } from '../../scripts/formula.mjs';
import { useVar, useSetVar, EstadoCtxVals } from './A2uiEstado';
import { normEstado } from '../../scripts/a2ui-state.mjs';
import { FormulaMath } from './A2uiMath';

// Ilhas interativas dos blocos A2UI (#53). O primeiro render (servidor e cliente) é igual ao bloco estático:
// todo o conteúdo no HTML, indexável e legível sem JS. Os controles só aparecem depois da hidratação.
const useHydrated = () => {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(true), []);
  return on;
};

// Análise da tabela (#140), calculada na geração: colunas iguais, maior/menor por coluna, variação contra a referência.
type Analise = { iguais?: boolean[]; extremos?: Record<string, { max: number; min: number }>; deltas?: Record<string, (Record<string, any> | null)[]> };
const fmtPct = (d: Record<string, any> | null | undefined) => {
  if (!d || d.sentido === 'estavel') return '';
  if (d.tipo === 'pontos') return `${d.diferenca > 0 ? '+' : ''}${String(d.diferenca).replace('.', ',')} p.p.`;
  return typeof d.percentual === 'number' ? `${d.percentual > 0 ? '+' : ''}${String(d.percentual).replace('.', ',')}%` : '';
};

export function TabelaInterativa({ titulo, colunas, linhas: todas, analise = {}, baseline, filtro, filtroColuna }: { titulo?: string; colunas: string[]; linhas: string[][]; analise?: Analise; baseline?: string; filtro?: string; filtroColuna?: number }) {
  const on = useHydrated();
  // #208: filtro vindo de um Controle (opção escolhida); vazio = todas as linhas. Índice original preservado abaixo.
  const escolha = useVar(filtro);
  const linhas = todas;
  // Mesma normalização do servidor (a2ui-state.mjs): sem acento e sem caixa.
  const passaFiltro = (r: string[]) => !escolha || filtroColuna === undefined || normEstado(r[filtroColuna]) === normEstado(escolha);
  const [sort, setSort] = useState<{ col: number; dir: SortDir } | null>(null);
  const [q, setQ] = useState('');
  const [soDif, setSoDif] = useState(false);
  // Índice original de cada linha, para a análise continuar certa depois de ordenar/filtrar.
  const rows = useMemo(() => {
    const comIdx = linhas.map((l, i) => [...l, String(i)]);
    const f = comIdx.filter((r) => passaFiltro(r) && filterRows([r.slice(0, -1)], q).length > 0);
    return sort ? sortRows(f, sort.col, sort.dir) : f;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linhas, q, sort, escolha, filtroColuna]);
  const iguais = analise.iguais || [];
  const temIguais = iguais.some(Boolean);
  const visivel = (j: number) => j === 0 || !(soDif && iguais[j]);
  const toggle = (col: number) => setSort((s) => (s?.col === col ? { col, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { col, dir: 'asc' }));
  const ariaSort = (i: number) => (sort?.col === i ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined);
  const marca = (orig: number, j: number) => {
    const e = analise.extremos?.[j];
    if (!e || e.max === e.min) return null;
    return orig === e.max ? <span className="a2ui-extremo">maior</span> : orig === e.min ? <span className="a2ui-extremo">menor</span> : null;
  };
  const delta = (orig: number, j: number) => {
    const t = fmtPct(analise.deltas?.[j]?.[orig]);
    return t ? <span className="a2ui-delta-cel">{t}{baseline ? ` vs ${baseline}` : ''}</span> : null;
  };
  return (
    <figure className="a2ui-block a2ui-tabela">
      {titulo && <figcaption className="a2ui-title">{titulo}</figcaption>}
      {on && (linhas.length >= FILTER_MIN_ROWS || temIguais) && (
        <div className="a2ui-tabela-ctrl">
          {linhas.length >= FILTER_MIN_ROWS && (
            <label className="a2ui-filtro">
              <span>Filtrar</span>
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Digite para filtrar" />
            </label>
          )}
          {temIguais && (
            <button type="button" className="a2ui-sort" aria-pressed={soDif} onClick={() => setSoDif((v) => !v)}>
              {soDif ? 'Mostrar tudo' : 'Só diferenças'}
            </button>
          )}
        </div>
      )}
      <div className="a2ui-scroll">
        <table>
          <thead>
            <tr>
              {colunas.map((c, i) => visivel(i) && (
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
            {rows.map((l, i) => {
              const orig = Number(l[l.length - 1]);
              return (
                <tr key={i}>{l.slice(0, -1).map((x, j) => !visivel(j) ? null : j === 0
                  ? <th key={j} scope="row">{x}{baseline === x ? <span className="a2ui-extremo">referência</span> : null}</th>
                  : <td key={j}>{x === '—' ? <span className="a2ui-ausente">não informado</span> : x}{marca(orig, j)}{delta(orig, j)}</td>)}</tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {on && q && <p className="a2ui-filtro-info" aria-live="polite">{rows.length} de {linhas.length} linhas</p>}
      {temIguais && <p className="a2ui-nota-fonte">Iguais em todos: {colunas.filter((_, j) => iguais[j]).join(', ')}. Maior/menor e variações calculados pelo PopCrash.</p>}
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

type Pergunta = { pergunta: string; opcoes: string[]; correta: number; explicacao?: string };

// Quiz: sem JS, as opções são uma lista e a resposta fica no <details> (no HTML, indexável).
// Com JS, cada opção vira botão; depois de responder, mostra se acertou e a explicação.
export function QuizInterativo({ titulo, perguntas }: { titulo: string; perguntas: Pergunta[] }) {
  const on = useHydrated();
  const [resp, setResp] = useState<(number | undefined)[]>([]);
  const pick = (q: number, o: number) => setResp((r) => {
    if (r[q] !== undefined) return r;
    const next = [...r];
    next[q] = o;
    return next;
  });
  const { acertos, respondidas } = quizScore(perguntas.map((p) => p.correta), resp);
  return (
    <section className="a2ui-block a2ui-quiz" aria-label={titulo}>
      <h2 className="a2ui-title">{titulo}</h2>
      {perguntas.map((p, qi) => {
        const r = resp[qi];
        return (
          <fieldset key={qi} className="a2ui-quiz-q">
            <legend>{p.pergunta}</legend>
            <ol>
              {p.opcoes.map((o, oi) => (
                <li key={oi} data-estado={r === undefined ? undefined : oi === p.correta ? 'certa' : oi === r ? 'errada' : undefined}>
                  {on ? (
                    <button type="button" onClick={() => pick(qi, oi)} disabled={r !== undefined} aria-pressed={r === oi}>{o}</button>
                  ) : o}
                </li>
              ))}
            </ol>
            {on && r !== undefined ? (
              <p className="a2ui-quiz-fb" aria-live="polite">
                <strong>{r === p.correta ? 'Acertou!' : `Resposta: ${p.opcoes[p.correta]}`}</strong>
                {p.explicacao && <span> {p.explicacao}</span>}
              </p>
            ) : (
              <details>
                <summary>Ver resposta</summary>
                <p>{p.opcoes[p.correta]}{p.explicacao && `. ${p.explicacao}`}</p>
              </details>
            )}
          </fieldset>
        );
      })}
      {on && respondidas === perguntas.length && perguntas.length > 1 && (
        <p className="a2ui-quiz-total" aria-live="polite">Você acertou {acertos} de {perguntas.length}.</p>
      )}
    </section>
  );
}

// Enquete: sem JS é um formulário comum (POST /api/enquete devolve o resultado numa página simples).
// Com JS vota sem sair da matéria e mostra os percentuais. Sem slug (prévia no /admin) não vota.
// Resultado da enquete: percentuais e total de votos.
function EnqueteResultado({ opcoes, counts }: { opcoes: string[]; counts: number[] }) {
  const pct = percentages(counts);
  const total = counts.reduce((a, b) => a + b, 0);
  return (
    <>
      <ul aria-live="polite">
        {opcoes.map((o, i) => (
          <li key={i}>
            <span>{o}</span> <strong>{pct[i]}%</strong>
            <span className="a2ui-enquete-bar" style={{ width: `${pct[i]}%` }} aria-hidden="true" />
          </li>
        ))}
      </ul>
      <p className="a2ui-nota-fonte">{total === 1 ? '1 voto' : `${total.toLocaleString('pt-BR')} votos`}</p>
    </>
  );
}

// Opções: sem JS, rádios do formulário; com JS, botões que votam sem sair da matéria.
function EnqueteOpcoes({ opcoes, on, disabled, send }: { opcoes: string[]; on: boolean; disabled: boolean; send: (i: number) => void }) {
  return (
    <ol>
      {opcoes.map((o, i) => (
        <li key={i}>
          {on
            ? <button type="button" disabled={disabled} onClick={() => send(i)}>{o}</button>
            : <label><input type="radio" name="opcao" value={i} required /> {o}</label>}
        </li>
      ))}
    </ol>
  );
}

// Chamada à API da enquete: devolve as contagens ou null.
async function pollCounts(req: Promise<Response | null>): Promise<number[] | null> {
  const res = await req;
  const data = res?.ok ? await res.json().catch(() => null) : null;
  return Array.isArray(data?.counts) ? data.counts : null;
}

export function EnqueteInterativa({ slug, poll, pergunta, opcoes }: { slug?: string; poll: string; pergunta: string; opcoes: string[] }) {
  const on = useHydrated();
  const [counts, setCounts] = useState<number[] | null>(null);
  const [erro, setErro] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = async (req: Promise<Response | null>) => {
    if (busy) return;
    setBusy(true);
    const c = await pollCounts(req);
    setErro(!c);
    if (c) setCounts(c);
    setBusy(false);
  };
  const opts = { signal: AbortSignal.timeout(10_000) };
  const send = (opcao: number) => load(fetch('/api/enquete', { ...opts, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug, poll, opcao }) }).catch(() => null));
  // Ver o resultado sem votar (#81).
  const peek = () => load(fetch(`/api/enquete?${new URLSearchParams({ slug: slug ?? '', poll })}`, opts).catch(() => null));
  const total = counts ? counts.reduce((a, b) => a + b, 0) : 0;
  const voted = total > 0;
  return (
    <section className="a2ui-block a2ui-enquete" id="enquete">
      <p className="a2ui-kicker">Enquete</p>
      <form method="post" action="/api/enquete">
        <fieldset>
          <legend className="a2ui-title">{pergunta}</legend>
          <input type="hidden" name="slug" value={slug ?? ''} />
          <input type="hidden" name="poll" value={poll} />
          {counts && !voted && <p aria-live="polite">Ainda sem votos. Seja o primeiro!</p>}
          {voted ? <EnqueteResultado opcoes={opcoes} counts={counts!} /> : <EnqueteOpcoes opcoes={opcoes} on={on} disabled={!slug || busy} send={send} />}
          {on && slug && !voted && <button type="button" className="a2ui-enquete-ver" onClick={peek} disabled={busy}>{counts ? 'Atualizar' : 'Ver resultado'}</button>}
          {!on && slug && <button type="submit" className="a2ui-enquete-votar">Votar</button>}
          {erro && <p role="alert">Não deu para carregar a enquete agora.</p>}
        </fieldset>
      </form>
    </section>
  );
}

// Contagem regressiva (#76): o HTML do servidor já traz a data; os dias que faltam são contados no navegador
// (a página é cacheada, então o número não pode vir do servidor).
export function ContagemInterativa({ titulo, nome, data, iso, horario, fuso }: { titulo: string; nome: string; data: string; iso: string; horario?: string; fuso?: string }) {
  const on = useHydrated();
  const dias = on ? daysUntil(iso) : null;
  const falta = dias === null ? null : dias > 1 ? `Faltam ${dias} dias` : dias === 1 ? 'Falta 1 dia' : dias === 0 ? 'É hoje' : 'Já lançado';
  return (
    <section className="a2ui-block a2ui-contagem" aria-label={titulo}>
      <h2 className="a2ui-title">{titulo}</h2>
      <p className="a2ui-contagem-nome">{nome}</p>
      <p><time dateTime={iso}>{data}</time>{horario && fuso && <span> · {horario} ({fuso})</span>}</p>
      {falta && <p className="a2ui-contagem-dias" aria-live="polite">{falta}</p>}
    </section>
  );
}

// Maratona (#80): lista na ordem da notícia (HTML completo sem JS). Com JS, cada item ganha um "já vi"
// guardado só neste navegador (localStorage); nada vai para o servidor.
type ItemMaratona = { nome: string; ano?: string; onde?: string; slug?: string };
export function MaratonaInterativa({ titulo, ordem, itens }: { titulo: string; ordem: string; itens: ItemMaratona[] }) {
  const on = useHydrated();
  const key = `popcrash:maratona:${itens.map((i) => i.nome).join('|').slice(0, 300)}`;
  const [vistos, setVistos] = useState<boolean[]>([]);
  useEffect(() => {
    try { setVistos(JSON.parse(localStorage.getItem(key) || '[]')); } catch { setVistos([]); }
  }, [key]);
  const toggle = (i: number) => {
    const next = itens.map((_, k) => (k === i ? !vistos[k] : !!vistos[k]));
    setVistos(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* modo privado: só na tela */ }
  };
  const feitos = itens.filter((_, k) => vistos[k]).length;
  return (
    <section className="a2ui-block a2ui-maratona" aria-label={titulo}>
      <h2 className="a2ui-title">{titulo}</h2>
      <p className="a2ui-nota-fonte">{ordem === 'cronologica' ? 'Ordem cronológica da história' : 'Ordem de lançamento'}</p>
      <ol>
        {itens.map((it, k) => (
          <li key={k} className={on && vistos[k] ? 'a2ui-visto' : undefined}>
            {on && <input type="checkbox" checked={!!vistos[k]} onChange={() => toggle(k)} aria-label={`Marcar ${it.nome} como visto`} />}
            {it.slug ? <a href={`/posts/${it.slug}`}>{it.nome}</a> : <strong>{it.nome}</strong>}
            {it.ano && <span> ({it.ano})</span>}
            {it.onde && <span className="a2ui-onde"> · {it.onde}</span>}
          </li>
        ))}
      </ol>
      {on && <p aria-live="polite" className="a2ui-progresso">{feitos} de {itens.length} vistos</p>}
    </section>
  );
}

// Recomendações (#89): lista completa no HTML; depois da hidratação, botões filtram por gênero ou plataforma.
export function RecomendacoesInterativa({ titulo, base, itens }: { titulo: string; base?: string; itens: Rec[] }) {
  const on = useHydrated();
  const [filtro, setFiltro] = useState('');
  const opcoes = recFilters(itens);
  const shown = filterRecs(itens, filtro);
  return (
    <section className="a2ui-block a2ui-recomendacoes" aria-label={titulo}>
      <h2 className="a2ui-title">{titulo}</h2>
      {base && <p className="a2ui-rec-base">Se você curtiu {base}:</p>}
      {on && opcoes.length >= 2 && (
        <div className="a2ui-rec-filtros" role="group" aria-label="Filtrar recomendações">
          {['', ...opcoes].map((o) => (
            <button key={o || 'todos'} type="button" aria-pressed={filtro === o} onClick={() => setFiltro(o)}>{o || 'Todos'}</button>
          ))}
        </div>
      )}
      <ul>
        {shown.map((r) => (
          <li key={r.nome}>
            <a href={`/busca?q=${encodeURIComponent(r.nome)}`}><strong>{r.nome}</strong></a>
            <span>{r.motivo}</span>
            {(r.genero || r.duracao || r.plataformas?.length) && (
              <small>{[r.genero, r.duracao, r.plataformas?.join(', ')].filter(Boolean).join(' · ')}</small>
            )}
          </li>
        ))}
      </ul>
      {on && filtro && <p className="a2ui-filtro-info" aria-live="polite">{shown.length} de {itens.length}</p>}
      <p className="a2ui-nota-fonte">Títulos citados na notícia; o motivo é um resumo do PopCrash. Clique para ver matérias sobre cada um.</p>
    </section>
  );
}

// Guia (#87): passos no HTML (SSR); depois da hidratação, caixas marcam o progresso, salvo só neste navegador.
type Passo = { nome: string; dica?: string; spoiler?: boolean };
export function GuiaInterativo({ titulo, jogo, versao, plataforma, passos }: { titulo: string; jogo?: string; versao?: string; plataforma?: string; passos: Passo[] }) {
  const on = useHydrated();
  const key = `popcrash:guia:${passos.map((p) => p.nome).join('|').slice(0, 300)}`;
  const [feitos, setFeitos] = useState<boolean[]>([]);
  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(key) || '[]'); setFeitos(Array.isArray(v) ? v.map(Boolean) : []); } catch { setFeitos([]); }
  }, [key]);
  const toggle = (i: number) => {
    const next = passos.map((_, k) => (k === i ? !feitos[k] : !!feitos[k]));
    setFeitos(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* modo privado: só na tela */ }
  };
  const total = passos.filter((_, k) => feitos[k]).length;
  const meta = [jogo, versao && `versão ${versao}`, plataforma].filter(Boolean).join(' · ');
  return (
    <section className="a2ui-block a2ui-guia" aria-label={titulo}>
      <h2 className="a2ui-title">{titulo}</h2>
      {meta && <p className="a2ui-nota-fonte">{meta}</p>}
      <ol>
        {passos.map((p, k) => (
          <li key={k} className={on && feitos[k] ? 'a2ui-visto' : undefined}>
            {on && <input type="checkbox" checked={!!feitos[k]} onChange={() => toggle(k)} aria-label={`Marcar ${p.nome} como feito`} />}
            <strong>{p.nome}</strong>
            {p.dica && (p.spoiler
              ? <details className="a2ui-spoiler"><summary>Mostrar dica (spoiler)</summary><p>{p.dica}</p></details>
              : <p>{p.dica}</p>)}
          </li>
        ))}
      </ol>
      {on && <p aria-live="polite" className="a2ui-progresso">{total} de {passos.length} feitos</p>}
    </section>
  );
}

// TierList (#90): sem JS, a lista de itens; com JS, o leitor escolhe S-D para cada item e compartilha por link.
// Nada vai para o servidor: a escolha fica no #hash da URL.
export function TierListInterativa({ titulo, itens }: { titulo: string; itens: string[] }) {
  const on = useHydrated();
  const [escolha, setEscolha] = useState<string[]>(() => itens.map(() => ''));
  const [copiado, setCopiado] = useState(false);
  useEffect(() => { setEscolha(decodeTiers(window.location.hash, itens.length)); }, [itens.length]);
  const set = (i: number, t: string) => {
    const next = escolha.map((x, k) => (k === i ? t : x));
    setEscolha(next);
    setCopiado(false);
    try { history.replaceState(null, '', `#tl=${encodeTiers(next)}`); } catch { /* sem history: só na tela */ }
  };
  const share = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopiado(true); } catch { setCopiado(false); }
  };
  const vazia = escolha.every((t) => !t);
  return (
    <section className="a2ui-block a2ui-tierlist" aria-label={titulo}>
      <h2 className="a2ui-title">{titulo}</h2>
      {!on && <ul>{itens.map((n) => <li key={n}>{n}</li>)}</ul>}
      {on && (
        <>
          <ul className="a2ui-tier-itens">
            {itens.map((n, i) => (
              <li key={n}>
                <span>{n}</span>
                <span role="group" aria-label={`Tier de ${n}`}>
                  {TIERS.map((t) => <button key={t} type="button" aria-pressed={escolha[i] === t} onClick={() => set(i, escolha[i] === t ? '' : t)}>{t}</button>)}
                </span>
              </li>
            ))}
          </ul>
          {vazia
            ? <p className="a2ui-nota-fonte">Escolha um tier para cada item.</p>
            : (
              <div className="a2ui-tier-grid">
                {TIERS.map((t) => (
                  <div key={t} className={`a2ui-tier a2ui-tier-${t}`}><strong>{t}</strong><span>{itens.filter((_, i) => escolha[i] === t).join(', ') || '—'}</span></div>
                ))}
              </div>
            )}
          {!vazia && <button type="button" className="a2ui-tier-share" onClick={share}>{copiado ? 'Link copiado' : 'Copiar link da minha lista'}</button>}
        </>
      )}
      <p className="a2ui-nota-fonte">Sua lista fica só no seu navegador e no link que você compartilhar. Itens citados na notícia.</p>
    </section>
  );
}

// Simulador (#141): campos numéricos com rótulo, limites e passo; a conta é a fórmula declarativa gravada
// (formula.mjs, sem eval). Sem JS, o bloco mostra o resultado com os valores padrão.
type SimEntrada = { id: string; rotulo: string; unidade?: string; padrao: number; min: number; max: number; passo: number };
type SimConstante = { id: string; rotulo: string; valor: number; unidade?: string };
const fmtSim = (v: number | null, unidade?: string) => {
  if (v === null) return 'não dá para calcular';
  const n = v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  return unidade ? (/^(R\$|US\$|\$|€|£)$/.test(unidade) ? `${unidade} ${n}` : `${n} ${unidade}`) : n;
};
export function SimuladorInterativo({ titulo, constantes, entradas, formula, resultado, premissas, fonte, ligacoes = {}, grafico }: {
  titulo: string; constantes: SimConstante[]; entradas: SimEntrada[]; formula: string; resultado: { rotulo: string; unidade?: string }; premissas: string[]; fonte?: string; ligacoes?: Record<string, string>; grafico?: string;
}) {
  const on = useHydrated();
  const [locais, setVals] = useState<Record<string, number>>(() => Object.fromEntries(entradas.map((e) => [e.id, e.padrao])));
  // #208: entrada ligada a um Controle segue o valor publicado (dentro da faixa da entrada).
  const globais = EstadoCtxVals();
  const vals = Object.fromEntries(entradas.map((e) => {
    const g = ligacoes[e.id] ? globais?.[ligacoes[e.id]] : undefined;
    return [e.id, typeof g === 'number' ? Math.min(e.max, Math.max(e.min, g)) : locais[e.id]];
  }));
  const ast = useMemo(() => parseFormula(formula, [...constantes, ...entradas].map((x) => x.id)), [formula, constantes, entradas]);
  const env = { ...Object.fromEntries(constantes.map((k) => [k.id, k.valor])), ...vals };
  const valor = ast ? evalFormula(ast, env) : null;
  const set = (e: SimEntrada, raw: string) => {
    const n = Number(raw.replace(',', '.'));
    if (Number.isFinite(n)) setVals((v) => ({ ...v, [e.id]: Math.min(e.max, Math.max(e.min, n)) }));
  };
  return (
    <section className="a2ui-block a2ui-simulador" aria-label={titulo}>
      <h2 className="a2ui-title">{titulo}</h2>
      <dl className="a2ui-sim-const">
        {constantes.map((k) => <div key={k.id}><dt>{k.rotulo}</dt><dd>{fmtSim(k.valor, k.unidade)}</dd></div>)}
      </dl>
      <div className="a2ui-sim-entradas">
        {entradas.map((e) => (
          <label key={e.id}>
            <span>{e.rotulo}{e.unidade ? ` (${e.unidade})` : ''}</span>
            {on && !(ligacoes[e.id] && globais)
              ? <input type="number" inputMode="decimal" min={e.min} max={e.max} step={e.passo} value={vals[e.id]} onChange={(ev) => set(e, ev.target.value)} />
              : <strong>{fmtSim(on ? vals[e.id] : e.padrao)}</strong>}
          </label>
        ))}
      </div>
      <p className="a2ui-sim-resultado" aria-live="polite">{resultado.rotulo}: <strong>{fmtSim(valor, resultado.unidade)}</strong></p>
      {grafico && ast && <SimCurva ast={ast} env={env} entrada={entradas.find((e) => e.id === grafico)} resultado={resultado} />}
      <details className="a2ui-sim-conta"><summary>Ver a conta</summary><FormulaMath expressao={formula} ids={[...constantes, ...entradas].map((x) => x.id)} /></details>
      <p className="a2ui-nota-fonte">
        Valores da notícia{fonte ? ` (fonte: ${fonte})` : ''}; os campos são premissas suas. Conta feita no seu navegador, nada é enviado.
      </p>
      {premissas.length > 0 && <ul className="a2ui-sim-premissas">{premissas.map((p, i) => <li key={i}>{p}</li>)}</ul>}
    </section>
  );
}

// #203 (InteractiveCanvas declarativo): curva do resultado ao longo de uma entrada, com as outras no valor atual.
// Pontos calculados pela mesma fórmula (SSR com os padrões; no navegador, com a escolha do leitor). SVG sem lib.
function SimCurva({ ast, env, entrada, resultado }: { ast: NonNullable<ReturnType<typeof parseFormula>>; env: Record<string, number>; entrada?: SimEntrada; resultado: { rotulo: string; unidade?: string } }) {
  if (!entrada || !(entrada.max > entrada.min)) return null;
  const N = 24;
  const pts = Array.from({ length: N + 1 }, (_, k) => {
    const x = entrada.min + ((entrada.max - entrada.min) * k) / N;
    return { x, y: evalFormula(ast, { ...env, [entrada.id]: x }) };
  }).filter((p): p is { x: number; y: number } => p.y !== null);
  if (pts.length < 2) return null;
  const ys = pts.map((p) => p.y);
  const [y0, y1] = [Math.min(0, ...ys), Math.max(...ys)];
  const W = 320;
  const H = 120;
  const px = (x: number) => 30 + ((x - entrada.min) / (entrada.max - entrada.min)) * (W - 40);
  const py = (y: number) => H - 20 - (y1 === y0 ? 0 : ((y - y0) / (y1 - y0)) * (H - 30));
  const atual = env[entrada.id];
  const yAtual = evalFormula(ast, env);
  return (
    <svg className="a2ui-sim-curva" viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`${resultado.rotulo} conforme ${entrada.rotulo}: de ${fmtSim(pts[0].y, resultado.unidade)} a ${fmtSim(pts[pts.length - 1].y, resultado.unidade)}`}>
      <line x1={30} y1={H - 20} x2={W - 10} y2={H - 20} className="a2ui-sim-eixo" />
      <polyline points={pts.map((p) => `${px(p.x).toFixed(1)},${py(p.y).toFixed(1)}`).join(' ')} className="a2ui-sim-linha" />
      {yAtual !== null && <circle cx={px(atual)} cy={py(yAtual)} r={5} className="a2ui-sim-ponto" />}
      <text x={30} y={H - 4} className="a2ui-sim-eixo-txt">{fmtSim(entrada.min)}</text>
      <text x={W - 10} y={H - 4} textAnchor="end" className="a2ui-sim-eixo-txt">{fmtSim(entrada.max)} {entrada.unidade || ''}</text>
    </svg>
  );
}

// Controle (#208): publica a escolha do leitor no runtime de estado. SSR/sem JS: mostra o valor inicial em texto.
// Número: campo de faixa com valor visível; opção: grupo de botões com aria-pressed, mais "Todos" quando sem inicial.
export function ControleInterativo({ rotulo, v, tipo, inicial, min = 0, max = 0, passo = 1, unidade, opcoes = [] }: {
  rotulo: string; v: string; tipo: 'numero' | 'opcao'; inicial: number | string; min?: number; max?: number; passo?: number; unidade?: string; opcoes?: string[];
}) {
  const on = useHydrated();
  const atual = useVar(v) ?? inicial;
  const set = useSetVar(v);
  const id = `ctl-${v}`;
  if (tipo === 'numero') {
    return (
      <div className="a2ui-block a2ui-controle">
        <label htmlFor={id}>{rotulo}{unidade ? ` (${unidade})` : ''}</label>
        {on
          ? <div className="a2ui-controle-faixa"><input id={id} type="range" min={min} max={max} step={passo} value={Number(atual)} onChange={(e) => set(Number(e.target.value))} /><output htmlFor={id}>{String(atual).replace('.', ',')}</output></div>
          : <p><strong>{String(inicial).replace('.', ',')}</strong></p>}
      </div>
    );
  }
  const todas = inicial === '' ? ['', ...opcoes] : opcoes;
  return (
    <div className="a2ui-block a2ui-controle" role="group" aria-label={rotulo}>
      <p className="a2ui-controle-rotulo">{rotulo}</p>
      {on
        ? <div className="a2ui-controle-opcoes">{todas.map((o) => <button key={o || 'todos'} type="button" aria-pressed={atual === o} onClick={() => set(o)}>{o || 'Todos'}</button>)}</div>
        : <p><strong>{inicial || 'Todos'}</strong> · {opcoes.join(', ')}</p>}
    </div>
  );
}

// Abas ligadas a uma variável (#208): quando outro bloco escolhe a opção, marca o rádio da aba com esse rótulo.
export function AbasLigadas({ v, alvo }: { v: string; alvo: Record<string, string> }) {
  const atual = useVar(v);
  useEffect(() => {
    const id = typeof atual === 'string' ? alvo[normEstado(atual)] : undefined;
    const el = id ? document.getElementById(id) : null;
    if (el instanceof HTMLInputElement) el.checked = true;
  }, [atual, alvo]);
  return null;
}
