'use client';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { sortRows, filterRows, recFilters, TIERS, encodeTiers, decodeTiers, filterRecs, type Rec, step, quizScore, FILTER_MIN_ROWS, type SortDir, buscaItens, BUSCA_MIN_ITENS, decisaoCaminhos, decisaoPasso, type DecPergunta, type DecResultado } from '../lib/interactive';
import { percentages } from '../lib/poll-key';
import { daysUntil, instanteUtc, icsEvento, tempoRelativo } from '../../scripts/datas.mjs';
import { parseFormula, evalFormula } from '../../scripts/formula.mjs';
import { alternaHabilidade, requisitos, custoNum, quadroDraft } from '../../scripts/grafos.mjs';
import { useVar, useSetVar, EstadoCtxVals } from './A2uiEstado';
import { normEstado } from '../../scripts/a2ui-state.mjs';
import { FormulaMath } from './A2uiMath';
import { vistaMapa, MUNDO } from '../../scripts/mapa-vista.mjs';
import { Badge, BotaoReset, Callout, CampoBusca, Chip, EmptyState, LinkCard, Skeleton } from './a2ui/ui';

// Ilhas interativas dos blocos A2UI (#53). O primeiro render (servidor e cliente) é igual ao bloco estático:
// todo o conteúdo no HTML, indexável e legível sem JS. Os controles só aparecem depois da hidratação.
const useHydrated = () => {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(true), []);
  return on;
};

// Progresso guardado só neste navegador (#80, #87, #205): Maratona, Guia, Checklist e coleção do Objetos.
// Chave pelo conteúdo (não pela URL), para a mesma lista em outra matéria lembrar o progresso. Modo privado: só na tela.
const useProgressoLocal = (key: string, total: number) => {
  const [marcados, setMarcados] = useState<boolean[]>([]);
  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(key) || '[]'); setMarcados(Array.isArray(v) ? v.map(Boolean) : []); } catch { setMarcados([]); }
  }, [key]);
  const grava = (next: boolean[]) => {
    setMarcados(next);
    try { if (next.some(Boolean)) localStorage.setItem(key, JSON.stringify(next)); else localStorage.removeItem(key); } catch { /* modo privado */ }
  };
  const alterna = (i: number) => grava(Array.from({ length: total }, (_, k) => (k === i ? !marcados[k] : !!marcados[k])));
  const feitos = Array.from({ length: total }, (_, k) => !!marcados[k]).filter(Boolean).length;
  return { marcados, alterna, feitos, reset: () => grava([]) };
};

// Análise da tabela (#140), calculada na geração: colunas iguais, maior/menor por coluna, variação contra a referência.
type Analise = { iguais?: boolean[]; extremos?: Record<string, { max: number; min: number }>; deltas?: Record<string, (Record<string, any> | null)[]> };
const fmtPct = (d: Record<string, any> | null | undefined) => {
  if (!d || d.sentido === 'estavel') return '';
  if (d.tipo === 'pontos') return `${d.diferenca > 0 ? '+' : ''}${String(d.diferenca).replace('.', ',')} p.p.`;
  return typeof d.percentual === 'number' ? `${d.percentual > 0 ? '+' : ''}${String(d.percentual).replace('.', ',')}%` : '';
};

// Controles da tabela (#53, #140, #205): filtro, só diferenças e restaurar.
function TabelaCtrl({ busca, temIguais, q, setQ, soDif, setSoDif, mudou, reset }: {
  busca: boolean; temIguais: boolean; q: string; setQ: (v: string) => void; soDif: boolean; setSoDif: (f: (v: boolean) => boolean) => void; mudou: boolean; reset: () => void;
}) {
  if (!busca && !temIguais) return null;
  return (
    <div className="a2ui-tabela-ctrl">
      {busca && <CampoBusca valor={q} onChange={setQ} />}
      {temIguais && (
        <button type="button" className="a2ui-sort" aria-pressed={soDif} onClick={() => setSoDif((v) => !v)}>
          {soDif ? 'Mostrar tudo' : 'Só diferenças'}
        </button>
      )}
      {mudou && <BotaoReset onClick={reset}>Restaurar tabela</BotaoReset>}
    </div>
  );
}
const FiltroInfo = ({ q, achados, total }: { q: string; achados: number; total: number }) => (achados
  ? <p className="a2ui-filtro-info" aria-live="polite">{achados} de {total} linhas</p>
  : <EmptyState aoVivo>Nenhuma linha com “{q}”.</EmptyState>);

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
      {on && <TabelaCtrl busca={linhas.length >= FILTER_MIN_ROWS} temIguais={temIguais} q={q} setQ={setQ} soDif={soDif} setSoDif={setSoDif}
        mudou={!!(sort || q || soDif)} reset={() => { setSort(null); setQ(''); setSoDif(false); }} />}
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
      {on && q && <FiltroInfo q={q} achados={rows.length} total={linhas.length} />}
      {temIguais && <Callout>Iguais em todos: {colunas.filter((_, j) => iguais[j]).join(', ')}. Maior/menor e variações calculados pelo PopCrash.</Callout>}
    </figure>
  );
}

type Evento = { data: string; iso?: string; texto: string };
// Cronologia (#53) navegável; no modo "narrativa" (#206, ScrollNarrative, escolhido pelo plano visual) todos os
// eventos ficam à vista e um marcador fixo (sticky) mostra o capítulo em leitura, atualizado pela rolagem
// (IntersectionObserver). Sem JS, a mesma lista ordenada; nada bloqueia a leitura nem a rolagem.
export function CronologiaInterativa({ titulo, eventos, modo }: { titulo: string; eventos: Evento[]; modo?: string }) {
  const on = useHydrated();
  const [cur, setCur] = useState(0);
  const items = useRef<(HTMLLIElement | null)[]>([]);
  const narrativa = modo === 'narrativa';
  useEffect(() => {
    if (!narrativa || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setCur(Number((e.target as HTMLElement).dataset.i));
    }, { rootMargin: '-45% 0px -50% 0px' });
    items.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [narrativa]);
  const go = (delta: number) => {
    const next = step(cur, delta, eventos.length);
    setCur(next);
    items.current[next]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); go(1); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); go(-1); }
  };
  const tempo = (e: Evento) => (e.iso ? <time dateTime={e.iso}>{e.data}</time> : <time>{e.data}</time>);
  if (narrativa) {
    return (
      <section className="a2ui-block a2ui-cronologia a2ui-narrativa" aria-label={titulo}>
        <h2 className="a2ui-title">{titulo}</h2>
        {/* Marcador fixo: existe no SSR (sem salto de layout); a rolagem só troca o texto. */}
        <p className="a2ui-narrativa-marca" aria-hidden="true">
          <span>{cur + 1}/{eventos.length}</span> {eventos[cur]?.data}
          <span className="a2ui-narrativa-prog" style={{ width: `${((cur + 1) / eventos.length) * 100}%` }} />
        </p>
        <ol>
          {eventos.map((e, i) => (
            <li key={i} data-i={i} ref={(el) => { items.current[i] = el; }} aria-current={on && i === cur ? 'step' : undefined}>
              {tempo(e)}<span>{e.texto}</span>
            </li>
          ))}
        </ol>
      </section>
    );
  }
  return (
    <section className="a2ui-block a2ui-cronologia" aria-label={titulo}>
      <h2 className="a2ui-title">{titulo}</h2>
      {/* Todos os eventos ficam visíveis: a navegação só destaca um por vez. */}
      <ol tabIndex={on ? 0 : undefined} onKeyDown={on ? onKey : undefined}>
        {eventos.map((e, i) => (
          <li key={i} ref={(el) => { items.current[i] = el; }} aria-current={on && i === cur ? 'step' : undefined}>
            {tempo(e)}<span>{e.texto}</span>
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

// ---- #206: agenda, glossário e cobertura ao vivo ----

// href/materia (#268): na home, cada lançamento leva à matéria de onde a data saiu.
type ItemAgenda = { nome: string; data: string; iso?: string; onde?: string[]; horario?: string; fuso?: string; status?: string; href?: string; materia?: string; fonte?: { nome: string; url: string } };
const hojeIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// Uma linha do calendário. hoje/hora vazios até a hidratação (SSR = bloco estático, sem "Já saiu" nem botão).
const statusAgenda = (i: ItemAgenda, hoje: string) => ({ passou: !!hoje && !!i.iso && i.iso < hoje, ehHoje: !!hoje && i.iso === hoje, adiado: i.status === 'adiado' });
function BadgesAgenda({ adiado, ehHoje, passou }: { adiado: boolean; ehHoje: boolean; passou: boolean }) {
  return (
    <>
      {adiado && <Badge as="em" tom="alerta" className="a2ui-status">Adiado</Badge>}
      {ehHoje && <Badge as="em" tom="destaque" className="a2ui-status">Hoje</Badge>}
      {passou && <Badge as="em" variante="contorno" className="a2ui-status">Já saiu</Badge>}
    </>
  );
}
const horarioAgenda = (i: ItemAgenda, hora: string) => (i.horario && i.fuso ? `${i.horario} (${i.fuso})${hora ? ` · no seu horário: ${hora}` : ''}` : '');
function ItemAgendaLi({ i, hoje, hora, podeBaixar, baixar }: { i: ItemAgenda; hoje: string; hora: string; podeBaixar: boolean; baixar: (i: ItemAgenda) => void }) {
  const st = statusAgenda(i, hoje);
  const classe = [st.adiado && 'a2ui-adiado', st.passou && 'a2ui-passou'].filter(Boolean).join(' ') || undefined;
  const horario = horarioAgenda(i, hora);
  const botao = podeBaixar && !!i.iso && !st.passou;
  return (
    <li className={classe}>
      <time dateTime={i.iso}>{i.data}</time>
      <strong>{i.nome}</strong>
      <BadgesAgenda {...st} />
      {horario && <span>{horario}</span>}
      {i.onde && <span>{i.onde.join(', ')}</span>}
      {i.href && i.materia && <span className="a2ui-agenda-fonte">Na matéria: <a href={i.href}>{i.materia}</a></span>}
      {!i.materia && i.fonte && <span className="a2ui-agenda-fonte">Fonte: <a href={i.fonte.url} target="_blank" rel="noopener noreferrer">{i.fonte.nome}</a></span>}
      {botao && <button type="button" className="a2ui-agenda" onClick={() => baixar(i)} aria-label={`Adicionar ${i.nome} à agenda`}>Adicionar à agenda</button>}
    </li>
  );
}

// Calendario (Calendar + ReleaseTimeline): SSR igual ao bloco estático. Com JS: "Já saiu"/"Hoje" pela data do leitor,
// horário no fuso do leitor (só fuso sem ambiguidade) e botão "Adicionar à agenda" (.ics gerado aqui, sem servidor).
export function CalendarioInterativo({ titulo, itens }: { titulo?: string; itens: ItemAgenda[] }) {
  const on = useHydrated();
  const hoje = on ? hojeIso() : '';
  const fusoLeitor = on ? Intl.DateTimeFormat().resolvedOptions().timeZone : '';
  const local = (i: ItemAgenda) => {
    const t = on && i.iso ? instanteUtc(i.iso, i.horario, i.fuso) : null;
    if (!t || fusoLeitor === 'America/Sao_Paulo') return '';
    return t.toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  };
  const baixar = (i: ItemAgenda) => {
    const ics = icsEvento({ nome: i.nome, iso: i.iso || '', horario: i.horario, fuso: i.fuso, onde: i.onde || [] });
    if (!ics) return;
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${i.nome.normalize('NFD').replace(/[^\w]+/g, '-').toLowerCase().slice(0, 40) || 'evento'}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <section className="a2ui-block a2ui-calendario">
      {titulo && <h2 className="a2ui-title">{titulo}</h2>}
      <ul>
        {itens.map((i, k) => <ItemAgendaLi key={k} i={i} hoje={hoje} hora={local(i)} podeBaixar={on} baixar={baixar} />)}
      </ul>
    </section>
  );
}

const ancora = (t: string) => `g-${t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
// Glossário: <dl> com âncora por termo (links #g-termo funcionam sem JS; :target destaca). Com 5+ termos, busca local.
export function GlossarioInterativo({ titulo, termos }: { titulo: string; termos: { termo: string; definicao: string }[] }) {
  const on = useHydrated();
  const [q, setQ] = useState('');
  const n = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const vis = q ? termos.filter((t) => n(`${t.termo} ${t.definicao}`).includes(n(q))) : termos;
  return (
    <section className="a2ui-block a2ui-glossario" aria-label={titulo}>
      <h2 className="a2ui-title">{titulo}</h2>
      {on && termos.length >= 5 && (
        <label className="a2ui-filtro">
          <span className="sr-only">Buscar termo</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar termo" />
        </label>
      )}
      <dl>
        {vis.map((t) => (
          <div key={t.termo} id={ancora(t.termo)} className="a2ui-termo">
            <dt><dfn>{t.termo}</dfn></dt>
            <dd>{t.definicao}</dd>
          </div>
        ))}
      </dl>
      {on && q && !vis.length && <EmptyState aoVivo>Nenhum termo com “{q}”.</EmptyState>}
    </section>
  );
}

type Entrada = { hora?: string; texto: string; em?: string };
const AO_VIVO_MS = 60_000;
const AO_VIVO_MAX_MIN = 360; // para de consultar depois de 6 h com a página aberta
// Hora fixa (Brasília, fuso do público do site) no SSR e no 1º render do cliente: mesmo texto nos dois (sem erro de
// hidratação nem salto). Depois da hidratação o leitor vê o tempo relativo ("há 5 min"), que não depende de fuso.
// A hora citada pela fonte ("14h32") aparece como a fonte escreveu.
const hhmm = (iso: string, comDia = false) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', ...(comDia ? { day: '2-digit', month: '2-digit' } : {}) });
// AoVivo (LiveBlog): SSR com as entradas gravadas. Com JS e status "ao-vivo": a cada 60 s, só com a aba visível,
// consulta /api/ao-vivo/<slug> (cache de 30 s na CDN, sem IA) e guarda as novas num aviso ("2 atualizações novas")
// que o leitor abre quando quiser: nada entra no meio do que ele está lendo. Tempo relativo calculado aqui.
export function AoVivoInterativo({ slug, titulo, evento, status, atualizado, entradas }: { slug?: string; titulo: string; evento?: string; status: string; atualizado?: string; entradas: Entrada[] }) {
  const on = useHydrated();
  const [lista, setLista] = useState(entradas);
  const [pendentes, setPendentes] = useState<Entrada[]>([]);
  const vistos = useRef(new Set(entradas.map((e) => e.texto)));
  const [estado, setEstado] = useState({ status, atualizado });
  const [, tick] = useState(0);
  useEffect(() => {
    if (!slug || estado.status !== 'ao-vivo') return;
    const fim = Date.now() + AO_VIVO_MAX_MIN * 60_000;
    const id = setInterval(async () => {
      tick((n) => n + 1);
      if (Date.now() > fim) return clearInterval(id);
      if (document.visibilityState !== 'visible') return;
      try {
        const r = await fetch(`/api/ao-vivo/${encodeURIComponent(slug)}`);
        if (!r.ok) return;
        const d = await r.json();
        if (!Array.isArray(d?.entradas)) return;
        setEstado({ status: d.status, atualizado: d.atualizado });
        const novas = d.entradas.filter((e: Entrada) => typeof e?.texto === 'string' && !vistos.current.has(e.texto));
        novas.forEach((e: Entrada) => vistos.current.add(e.texto));
        if (novas.length) setPendentes((p) => [...novas, ...p]);
      } catch { /* rede fora: tenta no próximo ciclo */ }
    }, AO_VIVO_MS);
    return () => clearInterval(id);
  }, [slug, estado.status]);
  const mostrar = () => { setLista((l) => [...pendentes, ...l].slice(0, 20)); setPendentes([]); };
  const vivo = estado.status === 'ao-vivo';
  return (
    <section className={`a2ui-block a2ui-aovivo${vivo ? ' a2ui-aovivo-on' : ''}`} aria-label={titulo}>
      <h2 className="a2ui-title">
        <Badge tom={vivo ? 'perigo' : 'neutro'}>{vivo ? 'Ao vivo' : 'Encerrado'}</Badge> {evento || titulo}
      </h2>
      {estado.atualizado && (
        <p className="a2ui-aovivo-atualizado">Atualizado <time dateTime={estado.atualizado}>{on ? tempoRelativo(estado.atualizado) : hhmm(estado.atualizado, true)}</time></p>
      )}
      <div aria-live="polite" className="a2ui-aovivo-aviso">
        {pendentes.length > 0 && <button type="button" onClick={mostrar}>{pendentes.length === 1 ? '1 atualização nova' : `${pendentes.length} atualizações novas`}: mostrar</button>}
      </div>
      <ol className="a2ui-aovivo-lista">
        {lista.map((e) => (
          <li key={e.texto}>
            <p className="a2ui-aovivo-hora">
              {e.hora && <strong>{e.hora}</strong>}
              {e.em && <time dateTime={e.em}>{on ? tempoRelativo(e.em) : hhmm(e.em)}</time>}
            </p>
            <p>{e.texto}</p>
          </li>
        ))}
      </ol>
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
      <Callout>{total === 1 ? '1 voto' : `${total.toLocaleString('pt-BR')} votos`}</Callout>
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

// Estado da enquete (votar, ver resultado), separado do markup.
function useEnquete(slug: string | undefined, poll: string) {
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
  const opts = () => ({ signal: AbortSignal.timeout(10_000) });
  const send = (opcao: number) => load(fetch('/api/enquete', { ...opts(), method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug, poll, opcao }) }).catch(() => null));
  // Ver o resultado sem votar (#81).
  const peek = () => load(fetch(`/api/enquete?${new URLSearchParams({ slug: slug ?? '', poll })}`, opts()).catch(() => null));
  const voted = !!counts && counts.reduce((a, b) => a + b, 0) > 0;
  return { counts, erro, busy, send, peek, voted };
}

// Miolo: resultado, esqueleto enquanto carrega ou as opções.
function EnqueteMiolo({ opcoes, on, slug, e }: { opcoes: string[]; on: boolean; slug?: string; e: ReturnType<typeof useEnquete> }) {
  if (e.voted) return <EnqueteResultado opcoes={opcoes} counts={e.counts!} />;
  // Resultado chegando (assíncrono): esqueleto no lugar das opções, com rótulo para leitor de tela.
  if (e.busy && !e.counts) return <Skeleton linhas={opcoes.length} rotulo="Carregando resultado da enquete" />;
  return <EnqueteOpcoes opcoes={opcoes} on={on} disabled={!slug || e.busy} send={e.send} />;
}

// #205: duelo (2 opções frente a frente) ou lista; o formato vem gravado pelo código.
const ENQUETE_ESTILO = {
  duelo: { cls: 'a2ui-block a2ui-enquete a2ui-enquete-duelo', kicker: 'Duelo' },
  lista: { cls: 'a2ui-block a2ui-enquete', kicker: 'Enquete' },
};

export function EnqueteInterativa({ slug, poll, pergunta, opcoes, formato }: { slug?: string; poll: string; pergunta: string; opcoes: string[]; formato?: string }) {
  const estilo = ENQUETE_ESTILO[formato === 'duelo' && opcoes.length === 2 ? 'duelo' : 'lista'];
  const on = useHydrated();
  const e = useEnquete(slug, poll);
  const podeVer = on && !!slug && !e.voted;
  return (
    <section className={estilo.cls} id="enquete">
      <p className="a2ui-kicker">{estilo.kicker}</p>
      <form method="post" action="/api/enquete">
        <fieldset>
          <legend className="a2ui-title">{pergunta}</legend>
          <input type="hidden" name="slug" value={slug ?? ''} />
          <input type="hidden" name="poll" value={poll} />
          {e.counts && !e.voted && <EmptyState aoVivo>Ainda sem votos. Seja o primeiro!</EmptyState>}
          <EnqueteMiolo opcoes={opcoes} on={on} slug={slug} e={e} />
          {podeVer && <button type="button" className="a2ui-enquete-ver" onClick={e.peek} disabled={e.busy}>{e.counts ? 'Atualizar' : 'Ver resultado'}</button>}
          {!on && slug && <button type="submit" className="a2ui-enquete-votar">Votar</button>}
          {e.erro && <p role="alert">Não deu para carregar a enquete agora.</p>}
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
  const { marcados: vistos, alterna: toggle, feitos } = useProgressoLocal(`popcrash:maratona:${itens.map((i) => i.nome).join('|').slice(0, 300)}`, itens.length);
  return (
    <section className="a2ui-block a2ui-maratona" aria-label={titulo}>
      <h2 className="a2ui-title">{titulo}</h2>
      <Callout>{ordem === 'cronologica' ? 'Ordem cronológica da história' : 'Ordem de lançamento'}</Callout>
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
  const [q, setQ] = useState('');
  const opcoes = recFilters(itens);
  const shown = buscaItens(filterRecs(itens, filtro), q, (r) => [r.nome, r.motivo, r.genero, ...(r.plataformas || [])]);
  return (
    <section className="a2ui-block a2ui-recomendacoes" aria-label={titulo}>
      <h2 className="a2ui-title">{titulo}</h2>
      {base && <p className="a2ui-rec-base">Se você curtiu {base}:</p>}
      {on && opcoes.length >= 2 && (
        <div className="a2ui-rec-filtros" role="group" aria-label="Filtrar recomendações">
          {['', ...opcoes].map((o) => (
            <Chip key={o || 'todos'} ativo={filtro === o} onClick={() => setFiltro(o)}>{o || 'Todos'}</Chip>
          ))}
        </div>
      )}
      {on && itens.length >= BUSCA_MIN_ITENS && <CampoBusca valor={q} onChange={setQ} rotulo="Buscar" placeholder="Nome, gênero ou plataforma" />}
      <ul>
        {shown.map((r) => (
          <LinkCard key={r.nome} href={`/busca?q=${encodeURIComponent(r.nome)}`} titulo={r.nome} descricao={r.motivo}
            meta={[r.genero, r.duracao, r.plataformas?.join(', ')].filter(Boolean).join(' · ') || undefined} />
        ))}
      </ul>
      {on && (filtro || q) && (shown.length
        ? <p className="a2ui-filtro-info" aria-live="polite">{shown.length} de {itens.length}</p>
        : <EmptyState aoVivo>Nada com esse filtro.</EmptyState>)}
      {on && (filtro || q) && <BotaoReset onClick={() => { setFiltro(''); setQ(''); }}>Limpar filtros</BotaoReset>}
      <Callout>Títulos citados na notícia; o motivo é um resumo do PopCrash. Clique para ver matérias sobre cada um.</Callout>
    </section>
  );
}

// Guia (#87): passos no HTML (SSR); depois da hidratação, caixas marcam o progresso, salvo só neste navegador.
type Passo = { nome: string; dica?: string; spoiler?: boolean };
export function GuiaInterativo({ titulo, jogo, versao, plataforma, passos }: { titulo: string; jogo?: string; versao?: string; plataforma?: string; passos: Passo[] }) {
  const on = useHydrated();
  const { marcados: feitos, alterna: toggle, feitos: total, reset } = useProgressoLocal(`popcrash:guia:${passos.map((p) => p.nome).join('|').slice(0, 300)}`, passos.length);
  const meta = [jogo, versao && `versão ${versao}`, plataforma].filter(Boolean).join(' · ');
  return (
    <section className="a2ui-block a2ui-guia" aria-label={titulo}>
      <h2 className="a2ui-title">{titulo}</h2>
      {meta && <Callout>{meta}</Callout>}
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
      {on && total > 0 && <BotaoReset onClick={reset}>Desmarcar tudo</BotaoReset>}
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
                  {TIERS.map((t) => <Chip key={t} className="a2ui-chip-tier" ativo={escolha[i] === t} onClick={() => set(i, escolha[i] === t ? '' : t)}>{t}</Chip>)}
                </span>
              </li>
            ))}
          </ul>
          {vazia
            ? <EmptyState>Escolha um tier para cada item.</EmptyState>
            : (
              <div className="a2ui-tier-grid">
                {TIERS.map((t) => (
                  <div key={t} className={`a2ui-tier a2ui-tier-${t}`}><strong>{t}</strong><span>{itens.filter((_, i) => escolha[i] === t).join(', ') || '—'}</span></div>
                ))}
              </div>
            )}
          {!vazia && <button type="button" className="a2ui-tier-share" onClick={share}>{copiado ? 'Link copiado' : 'Copiar link da minha lista'}</button>}
          {!vazia && <BotaoReset onClick={() => { setEscolha(itens.map(() => '')); setCopiado(false); try { history.replaceState(null, '', window.location.pathname + window.location.search); } catch { /* só na tela */ } }}>Limpar lista</BotaoReset>}
        </>
      )}
      <Callout>Sua lista fica só no seu navegador e no link que você compartilhar. Itens citados na notícia.</Callout>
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
              ? (
                // #272: slider para o toque (setas do teclado mudam o valor) e campo numérico para o valor exato.
                <span className="a2ui-sim-campos">
                  <input type="range" aria-label={e.rotulo} min={e.min} max={e.max} step={e.passo} value={vals[e.id]} onChange={(ev) => set(e, ev.target.value)} />
                  <input type="number" inputMode="decimal" aria-label={`${e.rotulo}, valor exato`} min={e.min} max={e.max} step={e.passo} value={vals[e.id]} onChange={(ev) => set(e, ev.target.value)} />
                </span>
              )
              : <strong>{fmtSim(on ? vals[e.id] : e.padrao)}</strong>}
          </label>
        ))}
      </div>
      <p className="a2ui-sim-resultado" aria-live="polite">{resultado.rotulo}: <strong>{fmtSim(valor, resultado.unidade)}</strong></p>
      {grafico && ast && <SimCurva ast={ast} env={env} entrada={entradas.find((e) => e.id === grafico)} resultado={resultado} />}
      <details className="a2ui-sim-conta"><summary>Ver a conta</summary><FormulaMath expressao={formula} ids={[...constantes, ...entradas].map((x) => x.id)} /></details>
      <Callout>
        Valores da notícia{fonte ? ` (fonte: ${fonte})` : ''}; os campos são premissas suas. Conta feita no seu navegador, nada é enviado.
      </Callout>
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

// #204 SkillTree: habilidades por nível (pré-requisito à esquerda). Sem JS, a árvore com "requer: ..." em texto.
// Com JS, o leitor monta a build: marcar exige os requisitos; desmarcar tira quem depende. Custo total só quando
// todas as marcadas têm custo citado. Salvo só no navegador (localStorage), nada vai para o servidor.
type Hab = { id: string; rotulo: string; detalhe?: string; custo?: string; nivel?: number };
type Liga = { de: string; para: string; rotulo?: string };
export function HabilidadesInterativa({ titulo, nos, conexoes }: { titulo: string; nos: Hab[]; conexoes: Liga[] }) {
  const on = useHydrated();
  const key = `popcrash:build:${nos.map((n) => n.id).join('|').slice(0, 300)}`;
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(key) || '[]'); setMarcadas(new Set(Array.isArray(v) ? v.filter((x) => nos.some((n) => n.id === x)) : [])); } catch { /* sem storage */ }
  }, [key, nos]);
  const salva = (next: Set<string>) => {
    setMarcadas(next);
    try { localStorage.setItem(key, JSON.stringify([...next])); } catch { /* modo privado: só na tela */ }
  };
  const req = requisitos(conexoes) as Map<string, string[]>;
  const nome = new Map(nos.map((n) => [n.id, n.rotulo]));
  const total = Math.max(0, ...nos.map((n) => n.nivel ?? 0)) + 1;
  const escolhidas = nos.filter((n) => marcadas.has(n.id));
  const custos = escolhidas.map((n) => custoNum(n.custo));
  const custo = escolhidas.length && custos.every(Number.isFinite) ? custos.reduce((a, b) => a + b, 0) : null;
  // Unidade como a fonte escreve; no plural quando houver uma escrita no plural ("pontos").
  const unidades = escolhidas.map((n) => (n.custo || '').replace(/^[\d.,\s]+/, '')).filter(Boolean);
  const unidade = (custo !== 1 && unidades.find((u) => /s$/.test(u))) || unidades[0] || '';
  return (
    <figure className="a2ui-block a2ui-diagrama a2ui-habilidades">
      <figcaption className="a2ui-title">{titulo}</figcaption>
      <ol className="a2ui-diag-niveis">
        {Array.from({ length: total }, (_, nv) => (
          <li key={nv}>
            <h3 className="a2ui-diag-etapa">Nível {nv + 1}</h3>
            <ul>
              {nos.filter((n) => (n.nivel ?? 0) === nv).map((n) => {
                const precisa = req.get(n.id) || [];
                const livre = precisa.every((r) => marcadas.has(r));
                return (
                  <li key={n.id} className={`a2ui-diag-no${on && marcadas.has(n.id) ? ' a2ui-hab-on' : ''}`}>
                    {on ? (
                      <label className="a2ui-hab-marca">
                        <input type="checkbox" checked={marcadas.has(n.id)} disabled={!livre && !marcadas.has(n.id)} onChange={() => salva(alternaHabilidade(marcadas, n.id, conexoes) as Set<string>)} />
                        <strong>{n.rotulo}</strong>
                      </label>
                    ) : <strong>{n.rotulo}</strong>}
                    {n.custo && <> <Badge variante="contorno">{n.custo}</Badge></>}
                    {precisa.length > 0 && <p className="a2ui-diag-saidas">Requer: {precisa.map((r) => nome.get(r)).join(', ')}</p>}
                    {n.detalhe && <p className="a2ui-diag-saidas">{n.detalhe}</p>}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ol>
      {on && (
        <p className="a2ui-progresso" aria-live="polite">
          Sua build: {escolhidas.length} de {nos.length} habilidades{custo !== null ? ` · custo total: ${custo}${unidade ? ` ${unidade}` : ''}` : ''}
          {escolhidas.length > 0 && <> <button type="button" className="a2ui-chip" onClick={() => salva(new Set())}>Limpar</button></>}
        </p>
      )}
    </figure>
  );
}

// #204 DraftSimulator: replay do draft. Sem JS, a tabela completa na ordem. Com JS, o leitor avança e volta passo
// a passo e vê o quadro de cada equipe naquele momento; o estado inicial após a hidratação é o draft completo.
type Pick = { numero?: number; equipe: string; acao: 'escolha' | 'veto'; escolha: string };
export function DraftInterativo({ titulo, evento, picks }: { titulo: string; evento?: string; picks: Pick[] }) {
  const on = useHydrated();
  const [k, setK] = useState(picks.length);
  const quadro = quadroDraft(picks, k) as { equipe: string; escolhas: string[]; vetos: string[] }[];
  const atual = picks[k - 1];
  return (
    <section className="a2ui-block a2ui-draft" aria-label={titulo}>
      <h2 className="a2ui-title">{titulo}</h2>
      {evento && <Callout>{evento}</Callout>}
      <div className="a2ui-draft-quadro">
        {quadro.map((q) => (
          <div key={q.equipe}>
            <h3 className="a2ui-diag-etapa">{q.equipe}</h3>
            <p>{q.escolhas.length ? q.escolhas.join(', ') : '—'}</p>
            {q.vetos.length > 0 && <p className="a2ui-draft-vetos">Vetos: {q.vetos.join(', ')}</p>}
          </div>
        ))}
      </div>
      {on && (
        <div className="a2ui-draft-controles">
          <button type="button" className="a2ui-chip" onClick={() => setK(0)} disabled={k === 0}>Do início</button>
          <button type="button" className="a2ui-chip" onClick={() => setK(Math.max(0, k - 1))} disabled={k === 0}>Anterior</button>
          <button type="button" className="a2ui-chip" onClick={() => setK(Math.min(picks.length, k + 1))} disabled={k === picks.length}>Próximo</button>
          <button type="button" className="a2ui-chip" onClick={() => setK(picks.length)} disabled={k === picks.length}>Ver tudo</button>
          <p aria-live="polite" className="a2ui-progresso">
            {k === 0 ? 'Antes da primeira escolha' : `Passo ${k} de ${picks.length}: ${atual.equipe} ${atual.acao === 'veto' ? 'vetou' : 'escolheu'} ${atual.escolha}`}
          </p>
        </div>
      )}
      <table className="a2ui-draft-ordem">
        <caption className="sr-only">Ordem do draft</caption>
        <thead><tr><th scope="col">#</th><th scope="col">Equipe</th><th scope="col">Ação</th><th scope="col">Escolha</th></tr></thead>
        <tbody>
          {picks.map((p, i) => (
            <tr key={i} aria-current={on && i === k - 1 ? 'step' : undefined} className={on && i >= k ? 'a2ui-draft-futuro' : undefined}>
              <td>{p.numero ?? i + 1}</td>
              <td>{p.equipe}</td>
              <td>{p.acao === 'veto' ? <Badge tom="perigo" variante="contorno">veto</Badge> : 'escolha'}</td>
              <td><strong>{p.escolha}</strong></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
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

// Checklist (#205): itens citados na notícia, no HTML (SSR) como lista; com JS, caixas marcam o progresso (só neste
// navegador), busca em listas longas e "Desmarcar tudo". Mesma base do Guia (useProgressoLocal).
type ItemChecklist = { nome: string; detalhe?: string };
export function ChecklistInterativo({ titulo, contexto, itens }: { titulo: string; contexto?: string; itens: ItemChecklist[] }) {
  const on = useHydrated();
  const [q, setQ] = useState('');
  const { marcados, alterna, feitos, reset } = useProgressoLocal(`popcrash:checklist:${itens.map((i) => i.nome).join('|').slice(0, 300)}`, itens.length);
  const visiveis = new Set(buscaItens(itens, q, (i) => [i.nome, i.detalhe]));
  return (
    <section className="a2ui-block a2ui-checklist" aria-label={titulo}>
      <h2 className="a2ui-title">{titulo}</h2>
      {contexto && <Callout>{contexto}</Callout>}
      {on && itens.length >= BUSCA_MIN_ITENS && <CampoBusca valor={q} onChange={setQ} rotulo="Buscar" />}
      <ul>
        {itens.map((it, k) => visiveis.has(it) && (
          <li key={k} className={on && marcados[k] ? 'a2ui-visto' : undefined}>
            {on && <input type="checkbox" id={`ck-${k}-${it.nome.length}`} checked={!!marcados[k]} onChange={() => alterna(k)} aria-label={`Marcar ${it.nome}`} />}
            <strong>{it.nome}</strong>
            {it.detalhe && <p>{it.detalhe}</p>}
          </li>
        ))}
      </ul>
      {on && q && visiveis.size === 0 && <EmptyState aoVivo>Nenhum item com “{q}”.</EmptyState>}
      {on && <p aria-live="polite" className="a2ui-progresso">{feitos} de {itens.length} feitos</p>}
      {on && feitos > 0 && <BotaoReset onClick={reset}>Desmarcar tudo</BotaoReset>}
    </section>
  );
}

// Objetos (#83) com coleção (#205, CollectibleTracker): cartões no HTML (SSR); com JS, busca, filtro por tipo e, quando
// é coleção, "Tenho" com progresso só neste navegador. Sem JS, os mesmos cartões.
const OBJ_LABEL: Record<string, string> = { armadura: 'Armadura', nave: 'Nave', arma: 'Arma', veiculo: 'Veículo', equipamento: 'Equipamento', artefato: 'Artefato', lugar: 'Lugar', traje: 'Traje', colecionavel: 'Colecionável', figura: 'Figura', carta: 'Carta', skin: 'Skin' };
type Objeto = { nome: string; tipo?: string; descricao: string; dono?: string; aparece?: string };
function ObjetoCartao({ o, colecao, marcado, alterna }: { o: Objeto; colecao: boolean; marcado: boolean; alterna: () => void }) {
  const rodape = [o.dono && `De ${o.dono}`, o.aparece && `Aparece em ${o.aparece}`].filter(Boolean).join(' · ');
  return (
    <li className={marcado ? 'a2ui-visto' : undefined}>
      {o.tipo && OBJ_LABEL[o.tipo] && <Badge variante="texto" tom="alerta" className="a2ui-obj-tipo">{OBJ_LABEL[o.tipo]}</Badge>}
      <h3>{o.nome}</h3>
      <p>{o.descricao}</p>
      {rodape && <small>{rodape}</small>}
      {colecao && <label className="a2ui-tenho"><input type="checkbox" checked={marcado} onChange={alterna} /> Tenho</label>}
    </li>
  );
}

function ObjetosFiltros({ itens, tipos, q, setQ, tipo, setTipo }: { itens: Objeto[]; tipos: string[]; q: string; setQ: (v: string) => void; tipo: string; setTipo: (v: string) => void }) {
  const busca = itens.length >= BUSCA_MIN_ITENS;
  if (tipos.length < 2 && !busca) return null;
  return (
    <div className="a2ui-tabela-ctrl">
      {busca && <CampoBusca valor={q} onChange={setQ} rotulo="Buscar" />}
      {tipos.length >= 2 && (
        <div className="a2ui-rec-filtros" role="group" aria-label="Filtrar por tipo">
          {['', ...tipos].map((t) => <Chip key={t || 'todos'} ativo={tipo === t} onClick={() => setTipo(t)}>{t ? OBJ_LABEL[t] : 'Todos'}</Chip>)}
        </div>
      )}
    </div>
  );
}

function ColecaoRodape({ feitos, total, reset }: { feitos: number; total: number; reset: () => void }) {
  return (
    <>
      <p aria-live="polite" className="a2ui-progresso">{feitos} de {total} na sua coleção</p>
      {feitos > 0 && <BotaoReset onClick={reset}>Zerar coleção</BotaoReset>}
    </>
  );
}

export function ObjetosInterativo({ titulo, universo, colecao = false, itens }: { titulo: string; universo?: string; colecao?: boolean; itens: Objeto[] }) {
  const on = useHydrated();
  const [q, setQ] = useState('');
  const [tipo, setTipo] = useState('');
  const { marcados, alterna, feitos, reset } = useProgressoLocal(`popcrash:colecao:${itens.map((i) => i.nome).join('|').slice(0, 300)}`, colecao ? itens.length : 0);
  const tipos = [...new Set(itens.map((i) => i.tipo).filter((t): t is string => !!t && !!OBJ_LABEL[t]))];
  const visiveis = new Set(buscaItens(itens.filter((i) => !tipo || i.tipo === tipo), q, (i) => [i.nome, i.descricao, i.dono, i.aparece]));
  const filtrando = on && !!(q || tipo);
  const rastreia = on && colecao;
  return (
    <section className={colecao ? 'a2ui-block a2ui-objetos a2ui-colecao' : 'a2ui-block a2ui-objetos'} aria-label={titulo}>
      <h2 className="a2ui-title">{titulo}{universo ? ` · ${universo}` : ''}</h2>
      {on && <ObjetosFiltros itens={itens} tipos={tipos} q={q} setQ={setQ} tipo={tipo} setTipo={setTipo} />}
      <ul>
        {itens.map((o, i) => visiveis.has(o) && <ObjetoCartao key={i} o={o} colecao={rastreia} marcado={rastreia && !!marcados[i]} alterna={() => alterna(i)} />)}
      </ul>
      {filtrando && visiveis.size === 0 && <EmptyState aoVivo>Nenhum item com esse filtro.</EmptyState>}
      {filtrando && <BotaoReset onClick={() => { setQ(''); setTipo(''); }}>Limpar filtros</BotaoReset>}
      {rastreia && <ColecaoRodape feitos={feitos} total={itens.length} reset={reset} />}
      {colecao && <Callout>Itens citados na notícia. O que você marca fica só neste navegador.</Callout>}
    </section>
  );
}

// Decisao (#205, DecisionTree): sem JS, a lista de respostas com o caminho que leva a cada uma (regras visíveis);
// com JS, o leitor responde uma pergunta por vez, volta e recomeça. Nada vai para o servidor; nenhuma IA na visita.
export function DecisaoInterativa({ titulo, perguntas, resultados }: { titulo: string; perguntas: DecPergunta[]; resultados: DecResultado[] }) {
  const on = useHydrated();
  const [trilha, setTrilha] = useState<{ id: string; opcao: number }[]>([]);
  const [resultado, setResultado] = useState<number | null>(null);
  const caminhos = useMemo(() => decisaoCaminhos(perguntas, resultados.length), [perguntas, resultados.length]);
  const atualId = trilha.length ? (decisaoPasso(perguntas, trilha[trilha.length - 1].id, trilha[trilha.length - 1].opcao)?.proxima ?? '') : perguntas[0]?.id;
  const atual = resultado === null ? perguntas.find((p) => p.id === atualId) : undefined;
  const responde = (opcao: number) => {
    if (!atual) return;
    const passo = decisaoPasso(perguntas, atual.id, opcao);
    if (!passo) return;
    const t = [...trilha, { id: atual.id, opcao }];
    setTrilha(t);
    if (passo.resultado !== undefined) setResultado(passo.resultado);
  };
  const volta = () => { setResultado(null); setTrilha((t) => t.slice(0, -1)); };
  const reset = () => { setResultado(null); setTrilha([]); };
  const respostas = trilha.map(({ id, opcao }) => { const p = perguntas.find((x) => x.id === id); return p ? `${p.texto} ${p.opcoes[opcao]?.rotulo}` : ''; });
  return (
    <section className="a2ui-block a2ui-decisao" aria-label={titulo}>
      <h2 className="a2ui-title">{titulo}</h2>
      {/* 1ª pergunta já no HTML do servidor (sem salto de layout ao hidratar); botões só funcionam com JS. */}
      {(
        <div className="a2ui-decisao-passo" aria-live="polite">
          {atual && (
            <fieldset>
              <legend>{atual.texto}</legend>
              <div className="a2ui-decisao-opcoes">
                {atual.opcoes.map((o, k) => <button key={k} type="button" disabled={!on} onClick={() => responde(k)}>{o.rotulo}</button>)}
              </div>
            </fieldset>
          )}
          {resultado !== null && resultados[resultado] && (
            <div className="a2ui-decisao-resultado">
              <p className="a2ui-kicker">Para você</p>
              <strong>{resultados[resultado].nome}</strong>
              <p>{resultados[resultado].motivo}</p>
            </div>
          )}
          {respostas.length > 0 && <p className="a2ui-filtro-info">Suas respostas: {respostas.join(' · ')}</p>}
          {trilha.length > 0 && (
            <div className="a2ui-tabela-ctrl">
              <button type="button" className="a2ui-reset" onClick={volta}>Voltar</button>
              <BotaoReset onClick={reset} />
            </div>
          )}
        </div>
      )}
      {/* Regras visíveis e conteúdo completo no HTML do servidor: cada resposta com os caminhos que levam a ela. */}
      <details className="a2ui-decisao-regras">
        <summary>Ver todas as respostas e como chegamos a elas</summary>
        <ol>
          {resultados.map((r, i) => (
            <li key={i}>
              <strong>{r.nome}</strong>
              <p>{r.motivo}</p>
              {caminhos[i]?.length > 0 && (
                <ul>{caminhos[i].map((c, k) => <li key={k}>{c.map((p) => `${p.pergunta} ${p.resposta}`).join(' → ')}</li>)}</ul>
              )}
            </li>
          ))}
        </ol>
      </details>
      <Callout>Opções citadas na notícia; as perguntas e os motivos são um resumo do PopCrash. Suas respostas ficam só na tela.</Callout>
    </section>
  );
}

// #199 Zoom: o SSR é um link para a imagem original (sem JS, abre a imagem). Com JS, abre um <dialog> com a imagem
// grande, zoom 1x a 3x (botões, clique, teclado + e -) e arraste pela rolagem; Esc fecha (nativo do <dialog>).
type Fig = { url: string; alt: string; width?: number; height?: number };
// Defesa extra na renderização: só https (a URL já foi conferida na gravação e na leitura, com lista de hosts).
const httpsOk = (u: string) => { try { return new URL(u).protocol === 'https:'; } catch { return false; } };
export function ZoomFigura({ i, className = '', priority = false }: { i: Fig; className?: string; priority?: boolean }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [nivel, setNivel] = useState(1);
  const abrir = (e: MouseEvent) => {
    if (!dlg.current?.showModal || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    setNivel(1);
    dlg.current.showModal();
  };
  const muda = (d: number) => setNivel((n) => Math.min(3, Math.max(1, n + d)));
  const tecla = (e: KeyboardEvent<HTMLDialogElement>) => {
    if (e.key === '+' || e.key === '=') muda(1);
    if (e.key === '-') muda(-1);
  };
  const dims = i.width && i.height ? { width: i.width, height: i.height } : {};
  if (!httpsOk(i.url)) return null;
  return (
    <>
      <a href={i.url} className={`a2ui-zoom ${className}`.trim()} onClick={abrir} aria-label={`Ampliar imagem: ${i.alt}`} target="_blank" rel="noopener">
        <img src={i.url} alt={i.alt} {...dims} loading={priority ? 'eager' : 'lazy'} decoding="async" />
      </a>
      <dialog ref={dlg} className="a2ui-zoom-dlg" aria-label={`Imagem ampliada: ${i.alt}`} onKeyDown={tecla}>
        <div className="a2ui-zoom-barra">
          <button type="button" onClick={() => muda(-1)} disabled={nivel <= 1} aria-label="Diminuir zoom">−</button>
          <span aria-live="polite">{nivel}x</span>
          <button type="button" onClick={() => muda(1)} disabled={nivel >= 3} aria-label="Aumentar zoom">+</button>
          <button type="button" onClick={() => dlg.current?.close()} aria-label="Fechar">✕</button>
        </div>
        <div className="a2ui-zoom-area">
          <img src={i.url} alt={i.alt} {...dims} loading="lazy" decoding="async" style={{ width: `${nivel * 100}%` }} onClick={() => setNivel((n) => (n >= 3 ? 1 : n + 1))} />
        </div>
      </dialog>
    </>
  );
}

// #199 Slider de comparação: sem JS a ComparacaoImagens alterna por rádio (Antes/Depois). Com JS, este controle
// (range nativo: teclado, leitor de tela, toque) sobrepõe as duas imagens na mesma caixa e mostra a nova a partir da
// posição. Caixa com proporção fixa no SSR: ligar o slider não muda o tamanho (sem CLS).
export function SliderComparacao({ antes, depois }: { antes: string; depois: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const on = useHydrated();
  const mover = (v: number) => ref.current?.closest<HTMLElement>('.a2ui-camadas-box')?.style.setProperty('--pos', `${v}%`);
  // Os rótulos (rádios do modo sem JS) continuam no lugar (sem CLS) e viram atalhos: Antes = tudo antes, Depois = tudo depois.
  useEffect(() => {
    const box = ref.current?.closest('.a2ui-camadas');
    if (!box) return;
    box.classList.add('a2ui-cmp-js');
    const radios = [...box.querySelectorAll<HTMLInputElement>(':scope > .a2ui-aba-radio')];
    const ir = (i: number) => () => { const v = i === 0 ? 100 : 0; if (ref.current) ref.current.value = String(v); mover(v); };
    const fns = radios.map((r, i) => { const f = ir(i); r.addEventListener('change', f); return f; });
    return () => { box.classList.remove('a2ui-cmp-js'); radios.forEach((r, i) => r.removeEventListener('change', fns[i])); };
  }, []);
  return (
    <input ref={ref} type="range" min={0} max={100} defaultValue={50} className="a2ui-cmp-range" hidden={!on}
      aria-label={`Comparar ${antes} e ${depois}: à esquerda, ${antes}; à direita, ${depois}`}
      onInput={(e) => mover(Number((e.target as HTMLInputElement).value))} />
  );
}

// #202 Player do trailer sob demanda: o SSR é a miniatura com link para o YouTube (sem JS, abre lá). Com JS, o clique
// troca a miniatura pelo player (youtube-nocookie) na mesma caixa 16:9 (sem CLS). Capítulos: minutagens de Cenas e
// Storyboard da mesma matéria disparam `a2ui:video` ({ videoId, t }) e o player abre naquele segundo.
const EVENTO_VIDEO = 'a2ui:video';
// Defesa em profundidade: o validador só grava videoId do código; aqui o id ainda é conferido antes de virar URL/seletor.
const YT_ID = /^[A-Za-z0-9_-]{11}$/;
export function PlayerVideo({ videoId, titulo }: { videoId: string; titulo: string }) {
  const [inicio, setInicio] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const ouvir = (e: Event) => {
      const d = (e as CustomEvent<{ videoId: string; t: number }>).detail;
      if (d?.videoId !== videoId) return;
      setInicio(Math.max(0, Math.floor(d.t)));
      box.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
    window.addEventListener(EVENTO_VIDEO, ouvir);
    return () => window.removeEventListener(EVENTO_VIDEO, ouvir);
  }, [videoId]);
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  if (!YT_ID.test(videoId)) return null;
  return (
    <div ref={box} className="a2ui-player" data-player={videoId}>
      {inicio === null ? (
        <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Assistir: ${titulo}`} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); setInicio(0); }}>
          <img src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`} alt={titulo} loading="lazy" width={480} height={360} />
          <span className="a2ui-play" aria-hidden="true">▶</span>
        </a>
      ) : (
        <iframe key={inicio} src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&start=${inicio}`} title={titulo}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" />
      )}
    </div>
  );
}

// Minutagem (VideoTimestamp): link para o momento no YouTube; com o player na página, abre nele (capítulo).
export function TempoLink({ videoId, tempo }: { videoId: string; tempo: string }) {
  const t = /^\d{1,2}(:\d{2}){1,2}$/.test(tempo) ? tempo.split(':').map(Number).reduce((s, n) => s * 60 + n, 0) : NaN;
  if (!YT_ID.test(videoId) || !Number.isFinite(t)) return <time className="a2ui-cena-tempo">{tempo}</time>;
  return (
    <a className="a2ui-cena-tempo" href={`https://www.youtube.com/watch?v=${videoId}&t=${t}s`} target="_blank" rel="noopener noreferrer" aria-label={`Ver no trailer em ${tempo}`}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || !document.querySelector(`[data-player="${videoId}"]`)) return;
        e.preventDefault();
        window.dispatchEvent(new CustomEvent(EVENTO_VIDEO, { detail: { videoId, t } }));
      }}>{tempo}</a>
  );
}

// #202 Player de terceiro sob demanda (Spotify, Sketchfab): o SSR é um cartão com capa, título, crédito e link oficial
// (sem JS, abre no provedor). O iframe só carrega no clique, na mesma caixa de tamanho fixo (sem CLS, sem peso na visita).
export function EmbedSobDemanda({ src, titulo, rotulo, classe, children }: { src: string; titulo: string; rotulo: string; classe: string; children: ReactNode }) {
  const [on, setOn] = useState(false);
  const hidratado = useHydrated();
  return (
    <div className={`a2ui-embed ${classe}`}>
      {on ? (
        <iframe src={src} title={titulo} loading="lazy" allow="autoplay; encrypted-media; fullscreen; xr-spatial-tracking" referrerPolicy="strict-origin-when-cross-origin" />
      ) : (
        <>
          {children}
          {hidratado && <button type="button" className="a2ui-embed-btn" onClick={() => setOn(true)}>{rotulo}</button>}
        </>
      )}
    </div>
  );
}

// #202 Panorama: rolagem lateral (sem JS, com teclado pelo foco); com JS, começa no centro e arrasta com o mouse.
export function ArrastePanorama() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const vista = ref.current?.closest<HTMLElement>('.a2ui-panorama-vista');
    if (!vista) {
      if (process.env.NODE_ENV !== 'production') console.warn('[ArrastePanorama] fora de .a2ui-panorama-vista: sem arraste (a rolagem continua)');
      return;
    }
    const centro = () => { vista.scrollLeft = (vista.scrollWidth - vista.clientWidth) / 2; };
    const img = vista.querySelector('img');
    if (img && !img.complete) img.addEventListener('load', centro, { once: true }); else centro();
    let x0 = 0, s0 = 0, arrastando = false;
    const down = (e: PointerEvent) => { if (e.pointerType !== 'mouse') return; arrastando = true; x0 = e.clientX; s0 = vista.scrollLeft; vista.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => { if (arrastando) vista.scrollLeft = s0 - (e.clientX - x0); };
    const up = () => { arrastando = false; };
    vista.addEventListener('pointerdown', down);
    vista.addEventListener('pointermove', move);
    vista.addEventListener('pointerup', up);
    vista.classList.add('a2ui-panorama-js');
    return () => { vista.removeEventListener('pointerdown', down); vista.removeEventListener('pointermove', move); vista.removeEventListener('pointerup', up); };
  }, []);
  return <span ref={ref} hidden />;
}

// Mapa (#208): SVG com a base do mundo e pontos numerados + lista (alternativa em texto). Destaque ligado entre
// lista e mapa; camada filtrada por um Controle (runtime de estado). SSR mostra tudo.
type LocalMapa = { nome: string; descricao?: string; camada?: string; geo?: { lat: number; lon: number; fonte: string; pagina: string } };
export function MapaInterativo({ titulo, locais, camada }: { titulo: string; locais: LocalMapa[]; camada?: string }) {
  const [ativo, setAtivo] = useState<number | null>(null);
  const escolha = useVar(camada);
  const vista = useMemo(() => vistaMapa(locais), [locais]);
  const visivel = (l: LocalMapa) => !escolha || (l.camada && normEstado(l.camada) === normEstado(String(escolha)));
  const comPonto = vista?.pontos.length ?? 0;
  return (
    <figure className="a2ui-block a2ui-mapa">
      <h2 className="a2ui-title">{titulo}</h2>
      {vista && (
        <svg className="a2ui-mapa-svg" viewBox={vista.viewBox} role="img" aria-label={`Mapa com ${comPonto} lugares: ${vista.pontos.map((p) => `${p.n}. ${p.l.nome}`).join(', ')}`} preserveAspectRatio="xMidYMid meet">
          <image href={MUNDO.src} x={0} y={0} width={MUNDO.w} height={MUNDO.h} preserveAspectRatio="none" />
          {vista.pontos.map((p) => (
            <g key={p.i} className={`a2ui-mapa-ponto${ativo === p.i ? ' ativo' : ''}${visivel(p.l) ? '' : ' oculto'}`}>
              <circle cx={p.x} cy={p.y} r={vista.r} />
              <text x={p.x} y={p.y} fontSize={vista.r * 1.2} textAnchor="middle" dominantBaseline="central">{p.n}</text>
            </g>
          ))}
        </svg>
      )}
      <ol className="a2ui-mapa-lista">
        {locais.map((l, i) => (
          <li key={i} hidden={!visivel(l)} className={ativo === i ? 'ativo' : undefined} onMouseEnter={() => setAtivo(i)} onMouseLeave={() => setAtivo(null)} onFocus={() => setAtivo(i)} onBlur={() => setAtivo(null)} tabIndex={l.geo ? 0 : -1}>
            <strong>{l.nome}</strong>{l.camada && <> <Badge>{l.camada}</Badge></>}
            {l.descricao && <span className="a2ui-mapa-desc"> {l.descricao}</span>}
            {!l.geo && <span className="a2ui-mapa-sem"> (sem ponto no mapa)</span>}
          </li>
        ))}
      </ol>
      <figcaption className="a2ui-nota-fonte">Posições aproximadas. Base: Natural Earth (domínio público). Coordenadas: Wikidata ({locais.filter((l) => l.geo).map((l, i, a) => <span key={i}><a href={l.geo!.pagina} rel="noopener nofollow" target="_blank">{l.nome}</a>{i + 1 < a.length ? ', ' : ''}</span>)}).</figcaption>
    </figure>
  );
}
