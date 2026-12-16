'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { editBlock, fillBlock } from '../../actions';
import { BlockIcon } from './BlockIcon';
import { ElencoFotos, type Pessoa } from './ElencoFotos';
import { GRUPOS, type Icone } from '@/lib/block-catalog';
import { chamar } from '@/lib/admin-call';

export type Tipo = { name: string; rotulo: string; grupo: string; icone: Icone; desc: string; combina: boolean };
export type Atual = { index: number; component: string; rotulo: string; titulo: string; at: number; icone: Icone; fixo: boolean; preview: ReactNode; pessoas?: Pessoa[]; imagens?: number };
type Arrasto = { kind: 'novo'; name: string } | { kind: 'mover'; index: number };
const SEGURAR_MS = 300; // dedo: tempo segurando até começar a arrastar
const ARRASTO_PX = 8; // distância que separa arrastar de tocar/rolar
const IA_CLIENTE_MS = 75_000; // o servidor desiste em 50 s (+ fotos); passou disso, a resposta não vem mais
type Montagem = { name: string; apos: number; estado: 'montando' | 'pronto' | 'erro'; bloco?: Record<string, unknown>; preview?: ReactNode; erro?: string };

// Aba Blocos para quem nunca mexeu (Douglas, 16/12): catálogo com desenho e explicação, arrastar o bloco para o
// ponto da matéria (dedo ou mouse; ou tocar no bloco e depois no lugar), a IA preenche com os dados da matéria,
// prévia antes de inserir. Blocos que já estão na matéria também mudam de lugar arrastando.
export function BlockStudio({ id, version, paragrafos, atuais, tipos }: {
  id: number; version: string; paragrafos: string[]; atuais: Atual[]; tipos: Tipo[];
}) {
  const [grupo, setGrupo] = useState<string>('Sugeridos');
  const [pego, setPego] = useState<Arrasto | null>(null); // escolhido por toque (sem arrastar)
  const [ghost, setGhost] = useState<{ x: number; y: number; label: string } | null>(null);
  const [alvo, setAlvo] = useState<number | null>(null);
  const [montagem, setMontagem] = useState<Montagem | null>(null);
  const [json, setJson] = useState('');
  const [busy, setBusy] = useState(false);
  const [remover, setRemover] = useState<number | null>(null);
  const [fotos, setFotos] = useState<number | null>(null);
  const [aviso, setAviso] = useState(''); // bloco Elenco com o painel de fotos aberto
  const drag = useRef<{ a: Arrasto; x0: number; y0: number; on: boolean; label: string; touch: boolean; timer: ReturnType<typeof setTimeout> } | null>(null);

  const lista = useMemo(() => (grupo === 'Sugeridos' ? tipos.filter((t) => t.combina) : tipos.filter((t) => t.grupo === grupo)), [grupo, tipos]);
  const zonaEm = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y)?.closest('[data-zona]') as HTMLElement | null;
    return el ? Number(el.dataset.zona) : null;
  };

  // Mouse: arrasta na hora. Dedo: segurar ~0,3 s e arrastar (sem segurar, a tela rola normal; um toque escolhe).
  useEffect(() => {
    const trava = (e: TouchEvent) => { if (drag.current?.on) e.preventDefault(); };
    document.addEventListener('touchmove', trava, { passive: false });
    return () => document.removeEventListener('touchmove', trava);
  }, []);
  function down(e: React.PointerEvent, a: Arrasto, label: string) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const d = { a, x0: e.clientX, y0: e.clientY, on: false, label, touch: e.pointerType !== 'mouse', timer: 0 as unknown as ReturnType<typeof setTimeout> };
    if (d.touch) {
      d.timer = setTimeout(() => {
        if (drag.current !== d) return;
        d.on = true;
        navigator.vibrate?.(20);
        setGhost({ x: d.x0, y: d.y0, label });
      }, SEGURAR_MS);
    } else {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    drag.current = d;
  }
  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const longe = Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > ARRASTO_PX;
    if (!d.on && longe && d.touch) { clearTimeout(d.timer); drag.current = null; return; } // está rolando a tela
    if (!d.on && longe) d.on = true;
    if (!d.on) return;
    setGhost({ x: e.clientX, y: e.clientY, label: d.label });
    setAlvo(zonaEm(e.clientX, e.clientY));
  }
  function cancel() {
    if (drag.current) clearTimeout(drag.current.timer);
    drag.current = null;
    setGhost(null);
    setAlvo(null);
  }
  function up(e: React.PointerEvent) {
    const d = drag.current;
    if (d) clearTimeout(d.timer);
    drag.current = null;
    setGhost(null);
    setAlvo(null);
    if (!d) return;
    if (!d.on) return setPego((p) => (p && JSON.stringify(p) === JSON.stringify(d.a) ? null : d.a)); // toque: escolhe
    const z = zonaEm(e.clientX, e.clientY);
    if (z !== null) soltar(d.a, z);
  }

  function soltar(a: Arrasto, zona: number) {
    setPego(null);
    if (a.kind === 'mover') return enviar({ op: 'apos', index: String(a.index), value: String(zona) });
    montar(a.name, zona);
  }
  async function montar(name: string, apos: number) {
    setMontagem({ name, apos, estado: 'montando' });
    const r = await chamar(() => fillBlock(id, name, apos), IA_CLIENTE_MS, 'A IA demorou demais e não respondeu. Tente de novo.');
    if ('error' in r) return setMontagem({ name, apos, estado: 'erro', erro: r.error });
    setJson(JSON.stringify(r.bloco, null, 2));
    setMontagem({ name, apos, estado: 'pronto', bloco: r.bloco, preview: r.preview });
  }
  async function enviar(campos: Record<string, string>) {
    setBusy(true);
    const fd = new FormData();
    fd.set('id', String(id));
    fd.set('version', version);
    for (const [k, v] of Object.entries(campos)) fd.set(k, v);
    // editBlock termina com redirect (a página recarrega com o bloco); erro de versão ou rede aparece aqui.
    const r = await chamar(() => editBlock(fd), 0).finally(() => setBusy(false));
    if (r && typeof r === 'object' && 'error' in r) setAviso(String(r.error));
  }
  const nomeDe = (n: string) => tipos.find((t) => t.name === n)?.rotulo ?? n;

  // Função (não componente): como componente, cada render do arrasto remontava os blocos e perdia o ponteiro.
  const zona = (k: number) => {
    const ativa = alvo === k;
    const aqui = atuais.filter((b) => b.at === k);
    return (
      <div key={`z${k}`} className={`bs-zona${ativa ? ' is-alvo' : ''}${pego ? ' is-pegando' : ''}`} data-zona={k}
        onClick={() => pego && soltar(pego, k)} role={pego ? 'button' : undefined}>
        {aqui.map((b) => (
          <div key={b.index} className={`bs-chip${remover === b.index ? ' is-remover' : ''}`}
            onPointerDown={(e) => !b.fixo && down(e, { kind: 'mover', index: b.index }, b.rotulo)} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}>
            <BlockIcon icone={b.icone} />
            <span className="bs-chip-nome"><strong>{b.rotulo}</strong>{b.titulo && <small>{b.titulo}</small>}{b.fixo && <small>Fica sempre no topo</small>}</span>
            <details className="bs-chip-ver" onPointerDown={(e) => e.stopPropagation()}>
              <summary>Ver</summary>
              <div className="bs-previa">{b.preview}</div>
            </details>
            {Boolean(b.imagens) && <a className="adm-btn" href={`/admin/posts/${id}?aba=fotos&bloco=${b.index}`} onPointerDown={(e) => e.stopPropagation()}>Imagens</a>}
            {b.pessoas && <button type="button" className="adm-btn" onPointerDown={(e) => e.stopPropagation()} onClick={() => setFotos(b.index)}>Fotos</button>}
            {remover === b.index
              ? <button type="button" className="adm-btn adm-reject" disabled={busy} onPointerDown={(e) => e.stopPropagation()} onClick={() => enviar({ op: 'remove', index: String(b.index) })}>Remover mesmo</button>
              : <button type="button" className="bs-x" aria-label={`Remover ${b.rotulo}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => setRemover(b.index)}>×</button>}
          </div>
        ))}
        <span className="bs-zona-dica">{pego ? 'Toque aqui para colocar' : ativa ? 'Solte aqui' : '+'}</span>
      </div>
    );
  };

  return (
    <div className="bs">
      <aside className="bs-catalogo">
        <h3>1. Escolha um bloco</h3>
        <p className="bs-ajuda">Arraste para o lugar na matéria. No celular: segure e arraste, ou toque no bloco e depois no “+” onde ele entra.</p>
        <div className="bs-grupos">
          {['Sugeridos', ...GRUPOS].map((g) => (
            <button key={g} type="button" className={`bs-grupo${grupo === g ? ' is-on' : ''}`} onClick={() => setGrupo(g)}>{g === 'Sugeridos' ? '★ Combinam com a matéria' : g}</button>
          ))}
        </div>
        {!lista.length && <p className="bs-ajuda">Nenhum tipo parece combinar pelo texto. Veja os grupos acima.</p>}
        <div className="bs-cards">
          {lista.map((t) => {
            const on = pego?.kind === 'novo' && pego.name === t.name;
            return (
              <div key={t.name} className={`bs-card${on ? ' is-on' : ''}`} onPointerDown={(e) => down(e, { kind: 'novo', name: t.name }, t.rotulo)}
                onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onContextMenu={(e) => e.preventDefault()} role="button" tabIndex={0} aria-pressed={on}>
                <BlockIcon icone={t.icone} />
                <strong>{t.rotulo}</strong>
                <span>{t.desc}</span>
                {t.combina && <em>Combina</em>}
              </div>
            );
          })}
        </div>
      </aside>

      <section className="bs-materia">
        <h3>2. Solte onde ele entra</h3>
        {aviso && <p className="adm-error" role="alert">{aviso}</p>}
        {pego && <p className="bs-pego">Escolhido: <strong>{pego.kind === 'novo' ? nomeDe(pego.name) : 'mover bloco'}</strong>. Toque num dos espaços “+” da matéria. <button type="button" className="adm-link" onClick={() => setPego(null)}>Cancelar</button></p>}
        {zona(0)}
        {paragrafos.map((p, i) => (
          <div key={i}>
            <p className="bs-par"><span>§{i + 1}</span> {p}</p>
            {zona(i + 1)}
          </div>
        ))}
      </section>

      {montagem && (
        <div className="bs-modal" role="dialog" aria-modal="true" aria-label="Prévia do bloco">
          <div className="bs-modal-box">
            <h3>{nomeDe(montagem.name)} depois do §{montagem.apos}</h3>
            {montagem.estado === 'montando' && <p className="bs-ajuda">A IA está lendo a matéria e a fonte para preencher o bloco… (até 1 minuto)</p>}
            {montagem.estado === 'erro' && <p className="adm-error" role="alert">{montagem.erro}</p>}
            {montagem.estado === 'pronto' && <>
              <p className="bs-ajuda">3. Confira como vai ficar. Os dados vieram da matéria e da fonte.</p>
              <div className="bs-previa">{montagem.preview}</div>
              <details className="bs-avancado">
                <summary>Ajustar os dados (avançado)</summary>
                <textarea value={json} onChange={(e) => setJson(e.target.value)} rows={12} spellCheck={false} />
              </details>
            </>}
            <div className="adm-actions">
              {montagem.estado === 'pronto' && (
                <button type="button" className="adm-btn adm-approve" disabled={busy}
                  onClick={() => enviar({ op: 'add', value: json, apos: String(montagem.apos) })}>{busy ? 'Inserindo…' : 'Inserir na matéria'}</button>
              )}
              {montagem.estado === 'erro' && <button type="button" className="adm-btn" onClick={() => montar(montagem.name, montagem.apos)}>Tentar de novo</button>}
              <button type="button" className="adm-btn" disabled={busy} onClick={() => setMontagem(null)}>{montagem.estado === 'pronto' ? 'Descartar' : 'Fechar'}</button>
            </div>
          </div>
        </div>
      )}

      {fotos !== null && (() => {
        const b = atuais.find((x) => x.index === fotos);
        return b?.pessoas ? <ElencoFotos id={id} version={version} index={b.index} pessoas={b.pessoas} onClose={() => setFotos(null)} /> : null;
      })()}

      {ghost && <div className="bs-ghost" style={{ left: ghost.x, top: ghost.y }}>{ghost.label}</div>}
    </div>
  );
}
