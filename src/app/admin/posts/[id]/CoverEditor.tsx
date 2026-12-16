'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { findCovers, loadImage, pollAi, saveBlockPhoto, saveEditorCover, startAi, stashImage } from '../../actions';
import { composeScreens, detectScreens } from './screens';
import { H, W, TONE_FILTER, applyPreset, logoQuery, splitCredits, stripRects, brandsIn, box, hit, visibleCredits, type Fade, type Fill, type Layer, type Look, type Preset, type Project, type Screen, toProject } from '@/lib/cover-editor';

type Item = { cover_url: string; cover_credit: string; cover_license: string; cover_source_url?: string | null; label?: string };
type Group = { source: string; error?: string; items: Item[] };
type Tab = 'materia' | 'busca' | 'arquivo' | 'ia';

const AI_CREDIT = 'Ilustração gerada por IA / PopCrash';
const HINT_MAX = 1600; // igual ao de src/lib/ai-cover.ts (limite do FLUX na NVIDIA)
const LOOK0: Look = { bg: 'blur', shade: true, tone: 'original' };

// ---------- desenho ----------
const cache = new Map<string, HTMLImageElement>();
function img(src: string, onLoad: () => void) {
  let el = cache.get(src);
  if (!el) {
    el = new Image();
    el.onload = onLoad;
    el.src = src;
    cache.set(src, el);
  }
  return el.complete && el.naturalWidth ? el : null;
}

function fadeMask(ctx: CanvasRenderingContext2D, fade: Fade, b: { left: number; top: number; w: number; h: number }) {
  if (fade === 'none') return;
  ctx.globalCompositeOperation = 'destination-in';
  let g: CanvasGradient;
  if (fade === 'round') {
    const r = Math.max(b.w, b.h) / 2;
    g = ctx.createRadialGradient(b.left + b.w / 2, b.top + b.h / 2, r * 0.35, b.left + b.w / 2, b.top + b.h / 2, r * 0.75);
    g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
  } else {
    g = ctx.createLinearGradient(b.left, 0, b.left + b.w, 0);
    g.addColorStop(0, fade === 'right' ? '#000' : 'rgba(0,0,0,0)');
    g.addColorStop(0.28, '#000'); g.addColorStop(0.72, '#000');
    g.addColorStop(1, fade === 'left' ? '#000' : 'rgba(0,0,0,0)');
  }
  ctx.fillStyle = g;
  ctx.fillRect(b.left, b.top, b.w, b.h);
  ctx.globalCompositeOperation = 'source-over';
}

function drawLayer(out: CanvasRenderingContext2D, l: Layer, el: HTMLImageElement, tone: string) {
  const tmp = document.createElement('canvas');
  tmp.width = W; tmp.height = H;
  const ctx = tmp.getContext('2d')!;
  const b = box(l);
  if (l.clip) { ctx.beginPath(); ctx.rect(l.clip.x, 0, l.clip.w, H); ctx.clip(); }
  ctx.filter = tone;
  ctx.drawImage(el, b.left, b.top, b.w, b.h);
  ctx.filter = 'none';
  fadeMask(ctx, l.fade, b);
  out.globalAlpha = l.opacity;
  out.drawImage(tmp, 0, 0);
  out.globalAlpha = 1;
}

function background(ctx: CanvasRenderingContext2D, look: Look, first: HTMLImageElement | null) {
  ctx.fillStyle = '#0e0e0e';
  ctx.fillRect(0, 0, W, H);
  if (look.bg !== 'blur' || !first) return;
  ctx.filter = 'blur(28px) brightness(0.45)';
  const k = Math.max(W / first.naturalWidth, H / first.naturalHeight) * 1.15;
  ctx.drawImage(first, (W - first.naturalWidth * k) / 2, (H - first.naturalHeight * k) / 2, first.naturalWidth * k, first.naturalHeight * k);
  ctx.filter = 'none';
}

function shade(ctx: CanvasRenderingContext2D) {
  const g = ctx.createLinearGradient(0, H * 0.6, 0, H);
  g.addColorStop(0, 'rgba(14,14,14,0)'); g.addColorStop(1, 'rgba(14,14,14,0.7)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

// Solta da memória as fotos que não estão mais em nenhuma camada.
function pruneCache(layers: Layer[]) {
  const keep = new Set(layers.flatMap((l) => [l.src, l.base ?? '']));
  for (const k of cache.keys()) if (!keep.has(k)) cache.delete(k);
}

function render(canvas: HTMLCanvasElement, layers: Layer[], look: Look, sel: string | null, guides: boolean, redraw: () => void, armed: number | null = null) {
  const ctx = canvas.getContext('2d')!;
  const els = layers.map((l) => img(l.src, redraw));
  background(ctx, look, els.find((e, i) => e && layers[i].opacity > 0.05) ?? null);
  layers.forEach((l, i) => { const el = els[i]; if (el && l.opacity > 0) drawLayer(ctx, l, el, TONE_FILTER[look.tone]); });
  if (look.shade) shade(ctx);
  const s = guides ? layers.find((l) => l.id === sel) : undefined;
  if (s) {
    const b = box(s);
    ctx.strokeStyle = '#ff6a00'; ctx.lineWidth = 3; ctx.setLineDash([12, 8]);
    ctx.strokeRect(b.left, b.top, b.w, b.h);
    ctx.setLineDash([]);
    drawSlots(ctx, s, armed);
  }
}

// Contorno e número de cada tela verde da camada selecionada (a escolhida para receber a próxima imagem em laranja).
function drawSlots(ctx: CanvasRenderingContext2D, l: Layer, armed: number | null) {
  const b = box(l);
  const at = ([x, y]: [number, number]) => [b.left + (x / l.iw) * b.w, b.top + (y / l.ih) * b.h] as const;
  (l.screens ?? []).forEach((sc, i) => {
    const pts = sc.q.map(at);
    ctx.beginPath();
    pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.lineWidth = 4;
    ctx.strokeStyle = i === armed ? '#ff6a00' : 'rgba(255,255,255,.85)';
    ctx.stroke();
    const cx = pts.reduce((a, p) => a + p[0], 0) / 4, cy = pts.reduce((a, p) => a + p[1], 0) / 4;
    ctx.fillStyle = i === armed ? '#ff6a00' : 'rgba(0,0,0,.7)';
    ctx.beginPath(); ctx.arc(cx, cy, 22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 24px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), cx, cy);
  });
}

// ---------- utilidades ----------
type Meta = { c: string; l: string; s: string; label: string; url?: string };
async function shrinkFile(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.88);
}

function sizeOf(src: string): Promise<{ iw: number; ih: number }> {
  return new Promise((ok, no) => { const el = new Image(); el.onload = () => ok({ iw: el.naturalWidth, ih: el.naturalHeight }); el.onerror = no; el.src = src; });
}

let seq = 0;
async function newLayer(src: string, meta: Meta): Promise<Layer> {
  const { iw, ih } = await sizeOf(src);
  return { id: `l${Date.now()}-${seq++}`, src, iw, ih, x: W / 2, y: H / 2, scale: 1, fade: 'none', opacity: 1, ...meta };
}

// ---------- partes da tela ----------
function Tile({ it, onAdd, busy }: { it: Item; onAdd: (it: Item) => void; busy: boolean }) {
  return (
    <button type="button" className="ce-tile" disabled={busy} onClick={() => onAdd(it)} title={it.cover_credit}>
      <img src={it.cover_url} alt={it.label ?? ''} loading="lazy" />
      <span>{it.label || it.cover_credit}</span>
      <b>+ Adicionar</b>
    </button>
  );
}

function SearchTab({ q0, groups0, auto, onAdd, busy }: { q0: string; groups0: Group[]; auto: boolean; onAdd: (it: Item) => void; busy: boolean }) {
  const [q, setQ] = useState(q0);
  const [groups, setGroups] = useState(groups0);
  const [loading, setLoading] = useState(false);
  async function run(term: string) {
    setLoading(true);
    setGroups(await findCovers(term));
    setLoading(false);
  }
  useEffect(() => { if (auto) run(q0); }, [auto, q0]);
  function go(e: React.FormEvent) {
    e.preventDefault();
    run(q);
  }
  const withItems = groups.filter((g) => g.items.length);
  return (
    <div>
      <form onSubmit={go} className="ce-search">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Palavras-chave (vários assuntos: A + B)" />
        <button className="adm-btn" disabled={loading}>{loading ? 'Buscando…' : 'Buscar'}</button>
      </form>
      {!withItems.length && <p className="adm-hint">{groups.find((g) => g.error)?.error ?? 'Nada encontrado. Tente outras palavras.'}</p>}
      {withItems.map((g) => (
        <div key={g.source} className="ce-group">
          <h4>{g.source}</h4>
          <div className="ce-tiles">{g.items.map((it) => <Tile key={it.cover_url} it={it} onAdd={onAdd} busy={busy} />)}</div>
        </div>
      ))}
    </div>
  );
}

function FileTab({ onLayer }: { onLayer: (src: string, meta: Meta) => void }) {
  const [link, setLink] = useState('');
  const [credit, setCredit] = useState('');
  const [msg, setMsg] = useState('');
  async function fromLink() {
    if (!credit.trim()) return setMsg('Informe o crédito da imagem.');
    setMsg('Abrindo…');
    const r = await loadImage(link);
    if ('error' in r) return setMsg(r.error);
    onLayer(r.data, { c: credit, l: '', s: link, label: 'Link', url: link });
    setMsg('');
  }
  async function fromFile(f?: File) {
    if (!f) return;
    try { onLayer(await shrinkFile(f), { c: credit || 'Arquivo enviado pela redação', l: '', s: '', label: f.name }); } catch { setMsg('Não consegui abrir esse arquivo.'); }
  }
  return (
    <div className="ce-form">
      <input placeholder="Crédito (obrigatório)" value={credit} onChange={(e) => setCredit(e.target.value)} />
      <div className="ce-search">
        <input type="url" placeholder="https://… link da imagem" value={link} onChange={(e) => setLink(e.target.value)} />
        <button type="button" className="adm-btn" onClick={fromLink}>Adicionar</button>
      </div>
      <label className="adm-btn ce-upload">Enviar do computador<input type="file" accept="image/*" hidden onChange={(e) => fromFile(e.target.files?.[0])} /></label>
      {msg && <p className="adm-hint">{msg}</p>}
    </div>
  );
}

function AiTab({ id, onLayer, onSearch }: { id: number; onLayer: (src: string, meta: Meta) => void; onSearch: (q: string) => void }) {
  const [hint, setHint] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const logos = logoQuery(hint);
  const brands = logos ? [] : brandsIn(hint);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  async function run() {
    if (logos) return onSearch(logos);
    setBusy(true);
    const t0 = Date.now();
    let r = await startAi(id, hint);
    while ('pending' in r && alive.current && Date.now() - t0 < 180_000) {
      setMsg(`Desenhando… ${Math.round((Date.now() - t0) / 1000)} s`);
      await new Promise((ok) => setTimeout(ok, 2000));
      r = await pollAi(id, r.pending);
    }
    if ('url' in r) {
      const got = await loadImage(r.url);
      if ('data' in got) { onLayer(got.data, { c: AI_CREDIT, l: 'ilustração, não é foto real', s: '', label: 'Ilustração IA', url: r.url }); setMsg('Pronto: entrou como camada. Ajuste e aplique.'); }
      else setMsg(got.error);
    } else setMsg('error' in r ? r.error : 'a IA não respondeu em 3 minutos');
    setBusy(false);
  }
  return (
    <div className="ce-form">
      <textarea className="ce-prompt" rows={10} maxLength={HINT_MAX} value={hint} onChange={(e) => setHint(e.target.value)} placeholder="Direção para a IA (pode ser longa e estruturada: cena, elementos, clima, cores, composição...)" />
      <small className="adm-hint">{hint.length} / {HINT_MAX} caracteres. O texto vai inteiro para a IA, sem resumo.</small>
      {brands.length > 0 && (
        <p className="adm-hint">
          A IA não desenha marcas reais ({brands.join(', ')}): a ilustração sai com ícones genéricos no lugar.
          Para os logos oficiais, gere a cena e depois{' '}
          <button type="button" className="adm-link" onClick={() => onSearch(brands.slice(0, 4).map((b) => `${b} logo`).join(' + '))}>busque os logos</button>{' '}
          para pôr como camadas.
        </p>
      )}
      {logos && <p className="adm-hint">A IA não desenha logos de marca. Vou buscar os logos oficiais (com crédito) para você pôr como camadas.</p>}
      <button type="button" className="adm-btn adm-approve" disabled={busy} onClick={run}>{busy ? 'Gerando…' : logos ? 'Buscar logos' : 'Gerar ilustração'}</button>
      <small className="adm-hint">Sem pessoas reais, rostos, texto ou logos. Não troca a capa: entra no editor para você ver antes.</small>
      {msg && <p className="adm-hint" role="status">{msg}</p>}
    </div>
  );
}

function LayerRow({ l, i, n, sel, onSel, set, move, remove, center }: {
  l: Layer; i: number; n: number; sel: boolean; onSel: () => void; set: (p: Partial<Layer>) => void; move: (d: number) => void; remove: () => void; center: () => void;
}) {
  return (
    <li className={`ce-layer${sel ? ' is-sel' : ''}${l.opacity < 0.05 ? ' is-off' : ''}`} onClick={onSel}>
      <img src={l.src} alt="" />
      <div className="ce-layer-main">
        <input value={l.c} placeholder="Crédito (obrigatório)" onChange={(e) => set({ c: e.target.value })} onClick={(e) => e.stopPropagation()} />
        <div className="ce-layer-btns">
          <button type="button" title="Pôr no centro do pôster" onClick={(e) => { e.stopPropagation(); center(); }}>★</button>
          <button type="button" title="Para frente" disabled={i === n - 1} onClick={(e) => { e.stopPropagation(); move(1); }}>▲</button>
          <button type="button" title="Para trás" disabled={i === 0} onClick={(e) => { e.stopPropagation(); move(-1); }}>▼</button>
          <button type="button" title={l.opacity < 0.05 ? 'Mostrar' : 'Esconder'} onClick={(e) => { e.stopPropagation(); set({ opacity: l.opacity < 0.05 ? 1 : 0 }); }}>{l.opacity < 0.05 ? '○' : '●'}</button>
          <button type="button" title="Remover" onClick={(e) => { e.stopPropagation(); remove(); }}>✕</button>
        </div>
      </div>
    </li>
  );
}

function Controls({ l, set, onSplit }: { l: Layer; set: (p: Partial<Layer>) => void; onSplit: (n: number) => void }) {
  return (
    <div className="ce-controls">
      <label>Zoom <input type="range" min={0.3} max={3} step={0.01} value={l.scale} onChange={(e) => set({ scale: Number(e.target.value) })} /></label>
      <label>Transparência <input type="range" min={0} max={1} step={0.01} value={l.opacity} onChange={(e) => set({ opacity: Number(e.target.value) })} /></label>
      <label>Bordas
        <select value={l.fade} onChange={(e) => set({ fade: e.target.value as Fade })}>
          <option value="none">Retas</option><option value="both">Dissolver nos lados</option><option value="left">Dissolver à esquerda</option>
          <option value="right">Dissolver à direita</option><option value="round">Dissolver em volta</option>
        </select>
      </label>
      {l.clip && <button type="button" className="adm-link" onClick={() => set({ clip: undefined })}>Soltar da fatia</button>}
      {!l.screens && <span className="ce-split">Foto montada?
        <button type="button" className="adm-link" onClick={() => onSplit(2)} title="Separa em 2 fotos lado a lado">Separar em 2</button>
        <button type="button" className="adm-link" onClick={() => onSplit(3)} title="Separa em 3 fotos lado a lado">Separar em 3</button>
      </span>}
    </div>
  );
}

function ScreensPanel({ l, armed, onArm, onChange }: { l: Layer; armed: number | null; onArm: (i: number | null) => void; onChange: (s: Screen[]) => void }) {
  const list = l.screens ?? [];
  const patch = (i: number, p: Partial<Screen>) => onChange(list.map((sc, k) => (k === i ? { ...sc, ...p } : sc)));
  return (
    <div className="ce-screens">
      <p><b>Telas verdes: {list.length}</b> · clique numa tela e depois numa imagem da biblioteca (logo, print, foto). A mão por cima continua por cima.</p>
      <div className="ce-slots">
        {list.map((sc, i) => (
          <div key={i} className={`ce-slot${armed === i ? ' is-on' : ''}`}>
            <button type="button" onClick={() => onArm(armed === i ? null : i)}>{sc.fill ? <img src={sc.fill.src} alt="" /> : null}Tela {i + 1}</button>
            <button type="button" title="Girar" disabled={!sc.fill} onClick={() => patch(i, { rot: (sc.rot + 1) % 4 })}>↻</button>
            <button type="button" title="Esvaziar" disabled={!sc.fill} onClick={() => patch(i, { fill: undefined })}>✕</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function ApplyBar({ ready, saving, r2, msg, onApply }: { ready: boolean; saving: boolean; r2: boolean; msg: { ok?: string; error?: string }; onApply: () => void }) {
  return (
    <div className="ce-apply">
      <button type="button" className="adm-btn adm-approve" disabled={!ready} onClick={onApply}>{saving ? 'Aplicando…' : 'Aplicar na matéria'}</button>
      {!r2 && <small>Precisa do R2 configurado na Vercel.</small>}
      {msg.error && <p className="adm-error" role="alert">{msg.error}</p>}
      {msg.ok && <p className="adm-ok" role="status">{msg.ok}</p>}
    </div>
  );
}

function Library({ id, own, groups, q, aiReady, busy, onAdd, onLayer }: {
  id: number; own: Item[]; groups: Group[]; q: string; aiReady: boolean; busy: boolean; onAdd: (it: Item) => void; onLayer: (src: string, meta: Meta) => void;
}) {
  const [tab, setTab] = useState<Tab>(own.length ? 'materia' : 'busca');
  const [sq, setSq] = useState({ q, auto: false });
  const search = (term: string) => { setSq({ q: term, auto: true }); setTab('busca'); };
  const tabs: [Tab, string][] = [['materia', `Da matéria (${own.length})`], ['busca', 'Buscar'], ['arquivo', 'Link ou arquivo'], ['ia', 'Ilustração IA']];
  const body: Record<Tab, () => React.ReactNode> = {
    materia: () => (own.length
      ? <div className="ce-tiles">{own.map((it) => <Tile key={it.cover_url} it={it} onAdd={onAdd} busy={busy} />)}</div>
      : <p className="adm-hint">A matéria não tem fotos com crédito. Use a busca.</p>),
    busca: () => <SearchTab key={sq.q} q0={sq.q} auto={sq.auto} groups0={groups} onAdd={onAdd} busy={busy} />,
    arquivo: () => <FileTab onLayer={onLayer} />,
    ia: () => (aiReady ? <AiTab id={id} onLayer={onLayer} onSearch={search} /> : <p className="adm-hint">Falta configurar as chaves da NVIDIA e do R2 na Vercel.</p>),
  };
  return (
    <aside className="ce-lib">
      <div className="ce-tabs" role="tablist">
        {tabs.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>
      {body[tab]()}
    </aside>
  );
}

async function reopen(p: Project): Promise<Layer[]> {
  const data = async (url: string) => { const r = await loadImage(url); if ('error' in r) throw new Error(r.error); return r.data; };
  return Promise.all(p.layers.map(async (pl, i) => {
    const src = await data(pl.url);
    const screens: Screen[] | undefined = pl.screens && await Promise.all(pl.screens.map(async (sc) => ({
      q: sc.q, rot: sc.rot, fill: sc.fill && { ...sc.fill, src: await data(sc.fill.url) },
    })));
    const filled = screens?.some((sc) => sc.fill);
    return {
      ...pl, id: `r${i}-${Date.now()}`, src: filled ? await composeScreens(src, screens!) : src,
      base: screens?.length ? src : undefined, screens,
    };
  }));
}

// ---------- editor ----------
// target: em vez da capa, troca uma foto do meio da matéria (ref de fotosDosBlocos), abrindo com a foto atual.
export function CoverEditor({ id, current, own, groups, q, aiReady, r2, project, target }: {
  id: number; current: { url: string; credit: string } | null; own: Item[]; groups: Group[]; q: string; aiReady: boolean; r2: boolean; project: Project | null;
  target?: { ref: string; version: string; start: Item | null };
}) {
  const router = useRouter();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [layers, setLayers] = useState<Layer[]>([]);
  const [look, setLook] = useState<Look>(LOOK0);
  const [sel, setSel] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [tick, setTick] = useState(0);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const [armed, setArmed] = useState<number | null>(null); // tela da camada selecionada que recebe a próxima imagem
  const now = useRef(layers);
  now.current = layers;

  useEffect(() => {
    pruneCache(layers);
    if (canvas.current) render(canvas.current, layers, look, sel, true, () => setTick((t) => t + 1), armed);
  }, [layers, look, sel, tick, armed]);
  useEffect(() => setArmed(null), [sel]);

  const set = (lid: string, p: Partial<Layer>) => setLayers((ls) => ls.map((l) => (l.id === lid ? { ...l, ...p } : l)));
  const selected = layers.find((l) => l.id === sel);

  async function updateScreens(lid: string, screens: Screen[]) {
    const l = now.current.find((x) => x.id === lid);
    if (!l?.base) return;
    set(lid, { screens });
    try { set(lid, { src: await composeScreens(l.base, screens) }); } catch { setMsg({ error: 'Não consegui montar as telas.' }); }
  }
  async function fillSlot(fill: Fill) {
    const l = selected!;
    const screens = (l.screens ?? []).map((sc, i) => (i === armed ? { ...sc, fill, rot: 0 } : sc));
    const next = screens.findIndex((sc, i) => !sc.fill && i !== armed);
    setArmed(next >= 0 ? next : null);
    await updateScreens(l.id, screens);
  }
  async function addLayer(src: string, meta: Meta) {
    if (selected?.screens && armed !== null) return fillSlot({ src, ...meta });
    const l = await newLayer(src, meta);
    setLayers((ls) => [...ls, l]);
    setSel(l.id);
    detectScreens(src).then((screens) => {
      if (!screens.length) return;
      set(l.id, { base: src, screens });
      setArmed(0);
      setMsg({ ok: `Achei ${screens.length} tela(s) verde(s). Escolha uma imagem para a tela 1.` });
    }).catch(() => setMsg({ error: 'Não consegui procurar telas verdes nesta imagem (a camada continua normal).' }));
  }
  // Capa montada (2-3 fotos lado a lado): vira uma camada por foto, para reusar só uma ou remontar.
  async function splitLayer(lid: string, n: number) {
    const l = layers.find((x) => x.id === lid);
    if (!l) return;
    const el = new Image();
    el.src = l.src;
    try { await el.decode(); } catch { return setMsg({ error: 'Não consegui abrir essa imagem.' }); }
    const credits = splitCredits(l.c, n);
    const parts = await Promise.all(stripRects(n, l.iw).map((r, i) => {
      const cv = document.createElement('canvas');
      cv.width = r.w; cv.height = l.ih;
      cv.getContext('2d')!.drawImage(el, r.x, 0, r.w, l.ih, 0, 0, r.w, l.ih);
      return newLayer(cv.toDataURL('image/jpeg', 0.92), { c: credits[i], l: l.l, s: l.s, label: `${l.label} (${i + 1}/${n})` });
    }));
    setLayers((ls) => ls.flatMap((x) => (x.id === lid ? applyPreset('split', parts) : [x])));
    setSel(parts[0].id);
    setMsg({ ok: `Separei em ${n} fotos. Apague as que não quiser ou arraste para remontar. Confira os créditos.` });
  }
  async function addItem(it: Item) {
    setBusy('add'); setMsg({});
    const r = await loadImage(it.cover_url);
    setBusy('');
    if ('error' in r) return setMsg({ error: `Não abriu essa imagem: ${r.error}` });
    await addLayer(r.data, { c: it.cover_credit, l: it.cover_license, s: it.cover_source_url ?? it.cover_url, label: it.label || it.cover_credit, url: it.cover_url });
  }

  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  }
  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    const p = point(e);
    const l = hit(layers.filter((x) => x.opacity > 0.05), p.x, p.y);
    if (!l) return setSel(null);
    setSel(l.id);
    drag.current = { id: l.id, dx: p.x - l.x, dy: p.y - l.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function moveP(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drag.current) return;
    const p = point(e);
    set(drag.current.id, { x: p.x - drag.current.dx, y: p.y - drag.current.dy });
  }
  function wheel(e: React.WheelEvent<HTMLCanvasElement>) {
    if (!selected) return;
    e.preventDefault();
    set(selected.id, { scale: Math.min(3, Math.max(0.3, selected.scale * (e.deltaY < 0 ? 1.05 : 0.95))) });
  }

  function reorder(i: number, d: number) {
    setLayers((ls) => { const a = [...ls]; const [x] = a.splice(i, 1); a.splice(i + d, 0, x); return a; });
  }
  function toCenter(lid: string) {
    setLayers((ls) => applyPreset('poster', [ls.find((l) => l.id === lid)!, ...ls.filter((l) => l.id !== lid)]));
    setLook((k) => ({ ...k, bg: 'blur' }));
  }
  function preset(p: Preset) {
    setLayers((ls) => applyPreset(p, ls));
    if (p === 'poster') setLook((k) => ({ ...k, bg: 'blur' }));
  }

  // Reabre a capa atual (feita no editor) com as mesmas fotos, posições e telas, para mexer sem começar do zero.
  useEffect(() => {
    if (!project) return;
    let alive = true;
    reopen(project).then((ls) => {
      if (!alive || !ls.length) return;
      setLayers(ls); setLook(project.look);
      setMsg({ ok: 'Capa atual reaberta: mexa à vontade e aplique de novo.' });
    }).catch(() => setMsg({ error: 'Não consegui reabrir a capa atual; monte de novo pela biblioteca.' }));
    return () => { alive = false; };
  }, [project]);

  // Foto do meio da matéria: abre com a foto atual como primeira camada.
  useEffect(() => {
    if (target?.start) addItem(target.start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.ref]);

  // Antes de salvar: foto que veio do computador (sem URL) sobe para o R2, para o projeto guardar só endereços.
  async function withUrls(ls: Layer[]): Promise<Layer[]> {
    const up = async (src: string) => { const r = await stashImage(src); if ('error' in r) throw new Error(r.error); return r.url; };
    return Promise.all(ls.map(async (l) => ({
      ...l,
      url: l.url ?? await up(l.base ?? l.src),
      screens: l.screens && await Promise.all(l.screens.map(async (sc) => (sc.fill && !sc.fill.url ? { ...sc, fill: { ...sc.fill, url: await up(sc.fill.src) } } : sc))),
    })));
  }

  async function apply() {
    const credits = visibleCredits(layers);
    if (!credits.length) return setMsg({ error: 'Adicione pelo menos uma imagem.' });
    if (credits.some((c) => !c.c)) return setMsg({ error: 'Falta crédito em alguma imagem visível.' });
    setBusy('save'); setMsg({});
    const out = document.createElement('canvas');
    out.width = W; out.height = H;
    await new Promise<void>((ok) => { render(out, layers, look, null, false, () => {}); ok(); });
    if (target) {
      const r = await saveBlockPhoto(id, target.version, target.ref, out.toDataURL('image/jpeg', 0.9), credits);
      setBusy('');
      if ('error' in r) return setMsg({ error: r.error });
      setMsg({ ok: 'Foto trocada na matéria.' });
      return router.refresh();
    }
    let project: Project | undefined;
    try {
      const ls = await withUrls(layers);
      setLayers(ls);
      project = toProject(ls, look);
    } catch { /* sem projeto: a capa salva igual, só não dá para reabrir */ }
    const r = await saveEditorCover(id, out.toDataURL('image/jpeg', 0.9), credits, project);
    setBusy('');
    if ('error' in r) return setMsg({ error: r.error });
    setMsg({ ok: 'Capa aplicada na matéria.' });
    router.refresh();
  }

  return (
    <section className="adm-card ce" id="capa">
      <div className="ce-head">
        <h2>{target ? 'Foto da matéria' : 'Capa'}</h2>
        {current && <span className="ce-now"><img src={current.url} alt="Capa atual" /> Atual · {current.credit || 'sem crédito'}</span>}
      </div>

      <div className="ce-body">
        <div className="ce-stage">
          <div className="ce-canvas-wrap">
            <canvas ref={canvas} width={W} height={H} className="ce-canvas" onPointerDown={down} onPointerMove={moveP}
              onPointerUp={() => { drag.current = null; }} onWheel={wheel} />
            {!layers.length && <p className="ce-empty">Adicione fotos ao lado. Depois arraste para posicionar e use a roda do mouse para o zoom.</p>}
          </div>

          <div className="ce-bar">
            <span>Modelo:</span>
            <button type="button" className="adm-btn" onClick={() => preset('single')}>Foto única</button>
            <button type="button" className="adm-btn" onClick={() => preset('split')}>Dividir</button>
            <button type="button" className="adm-btn" onClick={() => preset('poster')}>Pôster (fundir)</button>
            <span>Tom:</span>
            <select value={look.tone} onChange={(e) => setLook({ ...look, tone: e.target.value as Look['tone'] })}>
              <option value="original">Original</option><option value="quente">Quente</option><option value="frio">Frio</option>
              <option value="dramatico">Dramático</option><option value="pb">Preto e branco</option>
            </select>
            <label><input type="checkbox" checked={look.bg === 'blur'} onChange={(e) => setLook({ ...look, bg: e.target.checked ? 'blur' : 'dark' })} /> Fundo desfocado</label>
            <label><input type="checkbox" checked={look.shade} onChange={(e) => setLook({ ...look, shade: e.target.checked })} /> Sombra embaixo</label>
          </div>

          {selected && <Controls l={selected} set={(p) => set(selected.id, p)} onSplit={(n) => splitLayer(selected.id, n)} />}
          {selected?.screens?.length ? <ScreensPanel l={selected} armed={armed} onArm={setArmed} onChange={(sc) => updateScreens(selected.id, sc)} /> : null}

          <ol className="ce-layers">
            {[...layers].map((l, i) => ({ l, i })).reverse().map(({ l, i }) => (
              <LayerRow key={l.id} l={l} i={i} n={layers.length} sel={l.id === sel} onSel={() => setSel(l.id)}
                set={(p) => set(l.id, p)} move={(d) => reorder(i, d)} remove={() => setLayers((ls) => ls.filter((x) => x.id !== l.id))} center={() => toCenter(l.id)} />
            ))}
          </ol>

          <ApplyBar ready={r2 && !busy && layers.length > 0} saving={busy === 'save'} r2={r2} msg={msg} onApply={apply} />
        </div>

        <Library id={id} own={own} groups={groups} q={q} aiReady={aiReady} busy={busy === 'add'} onAdd={addItem} onLayer={addLayer} />
      </div>
    </section>
  );
}
