'use client';

import { useEffect, useRef, useState } from 'react';
import { moreCovers, pollAi, setComposite, setCover, setMontage, startAi } from '../../actions';
import { ArtDirector } from './ArtDirector';
import { FuseButton } from './FuseButton';

type Slot = { u: string; c: string; l: string; s: string; x: number; y: number; z: number; file?: File; preview?: string };
type Item = { cover_url: string; cover_credit: string; cover_license: string; cover_source_url?: string | null; label?: string };
type Group = { source: string; error?: string; items: Item[]; term?: string; base?: string; page?: number; hasMore?: boolean };

const EMPTY: Slot = { u: '', c: '', l: '', s: '', x: 50, y: 50, z: 1 };
const src = (p: Slot) => p.preview || (/^https:\/\//.test(p.u.trim()) ? p.u.trim() : '');

// Reduz o arquivo no navegador (até 2000 px de largura, JPEG): cabe no limite do server action e sobe rápido.
async function shrink(file: File): Promise<File> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 2000 / bmp.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.88));
  return blob ? new File([blob], 'capa.jpg', { type: 'image/jpeg' }) : file;
}

function dataUrlBlob(url: string): Blob {
  const [head, b64] = url.split(',');
  const bin = atob(b64 ?? '');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: head.match(/data:([^;]+)/)?.[1] ?? 'image/jpeg' });
}

// Mesmo recorte do servidor (composeCropped): cover + foco em % + zoom a partir do foco.
// Mesma conta do servidor (composeCropped em cover-montage.ts; mudou lá, mude aqui), em % da fatia:
// a prévia mostra exatamente o pedaço que vai ser salvo.
const CW = 1200, CH = 630, CGAP = 8;
function slicesOf(n: number) {
  const w = Math.floor((CW - CGAP * (n - 1)) / n);
  return Array.from({ length: n }, (_, i) => ({ left: i * (w + CGAP), width: i === n - 1 ? CW - i * (w + CGAP) : w }));
}
function cropBox(p: Slot, sw: number, iw: number, ih: number) {
  const s = Math.max(sw / iw, CH / ih) * Math.min(3, Math.max(1, p.z));
  const rw = Math.max(sw, Math.round(iw * s)), rh = Math.max(CH, Math.round(ih * s));
  const left = Math.round((rw - sw) * p.x / 100), top = Math.round((rh - CH) * p.y / 100);
  return { position: 'absolute' as const, maxWidth: 'none', width: `${(rw / sw) * 100}%`, height: `${(rh / CH) * 100}%`, left: `${(-left / sw) * 100}%`, top: `${(-top / CH) * 100}%` };
}

function CropSlot({ p, sw, alt }: { p: Slot; sw: number; alt: string }) {
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  return (
    <img src={src(p)} alt={alt} onLoad={(e) => setDims({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
      style={dims ? cropBox(p, sw, dims.w, dims.h) : { width: '100%', height: '100%', objectFit: 'cover' }} />
  );
}

const AI_MAX_WAIT_MS = 180_000;
const AI_POLL_EVERY_MS = 2000;

// Capa por IA: dispara e vai perguntando à NVIDIA (via servidor) até a imagem sair, por até 3 minutos.
function AiCoverForm({ id }: { id: number }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  async function run(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    const t0 = Date.now();
    const tick = () => setMsg(`Gerando… ${Math.round((Date.now() - t0) / 1000)} s`);
    tick();
    let r = await startAi(id, String(new FormData(e.currentTarget).get('hint') ?? ''));
    while ('pending' in r && Date.now() - t0 < AI_MAX_WAIT_MS) {
      tick();
      await new Promise((ok) => setTimeout(ok, AI_POLL_EVERY_MS));
      r = await pollAi(id, r.pending);
    }
    if ('done' in r) { setMsg('Pronto! Atualizando…'); location.reload(); return; }
    setMsg(`Erro: ${'error' in r ? r.error : 'a IA não respondeu em 3 minutos; tente de novo'}`);
    setBusy(false);
  }
  return (
    <form onSubmit={run} className="adm-fields">
      <input name="hint" maxLength={300} placeholder="Direção opcional (ex.: estádio lotado à noite, clima tenso)" />
      <small className="adm-hint">A IA lê a matéria e desenha uma ilustração (sem pessoas reais, rostos, texto ou logos). Pode levar 1 a 2 minutos; deixe a página aberta. Substitui a capa atual, com crédito &quot;Ilustração gerada por IA&quot;.</small>
      {msg && <p className={msg.startsWith('Erro') ? 'adm-error' : 'adm-hint'} role="status">{msg}</p>}
      <button className="adm-btn adm-approve" disabled={busy}>{busy ? 'Gerando…' : 'Gerar capa com IA'}</button>
    </form>
  );
}

// Uma fonte da busca, com "Carregar mais" (próxima página de 8 na mesma fonte, sem recarregar a página).
function SourceGroup({ g, open, slots, pick }: { g: Group; open: boolean; slots: Slot[]; pick: (i: number, c: Item) => void }) {
  const [items, setItems] = useState(g.items);
  const [page, setPage] = useState(g.page ?? 0);
  const [hasMore, setHasMore] = useState(Boolean(g.hasMore));
  const [loading, setLoading] = useState(false);
  async function more() {
    setLoading(true);
    const r = await moreCovers(g.term ?? '', g.base ?? g.source, page + 1);
    const known = new Set(items.map((x) => x.cover_url));
    setItems([...items, ...r.items.filter((x) => !known.has(x.cover_url))]);
    setPage(page + 1);
    setHasMore(r.hasMore);
    setLoading(false);
  }
  return (
    <details className="adm-source adm-acc" open={open}>
      <summary>{g.source} <small>{g.error ? `erro: ${g.error}` : `${items.length}${hasMore ? '+' : ''} resultado(s)`}</small></summary>
      <div className="adm-grid">
        {items.map((c) => {
          const at = slots.findIndex((x) => x.u === c.cover_url);
          return (
            <div key={c.cover_url} className={`adm-option${at >= 0 ? ' is-picked' : ''}`}>
              <img src={c.cover_url} alt={c.label ?? ''} loading="lazy" />
              <p title={c.cover_credit}>{c.label || c.cover_credit}</p>
              <div className="adm-actions adm-left">
                {slots.map((_, i) => (
                  <button key={i} type="button" className={`adm-btn${at === i ? ' adm-approve' : ''}`} onClick={() => pick(i, c)}>
                    {slots.length === 1 ? 'Escolher' : `Imagem ${i + 1}`}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {hasMore && <button type="button" className="adm-btn adm-more" disabled={loading} onClick={more}>{loading ? 'Carregando…' : 'Carregar mais'}</button>}
    </details>
  );
}

export function CoverStudio({ id, current, groups, q, title, erro, aiReady, r2 }: {
  id: number; aiReady: boolean; r2: boolean; current: { url: string; credit: string } | null; groups: Group[]; q: string; title: string; erro?: string;
}) {
  const [slots, setSlots] = useState<Slot[]>([{ ...EMPTY }, { ...EMPTY }]);
  const [busy, setBusy] = useState(false);

  // As escolhas sobrevivem a uma nova busca (que recarrega a página): ficam no sessionStorage desta matéria.
  // Arquivo enviado fica como data URL (já reduzido), e vira arquivo de novo na hora de salvar.
  const key = `popcrash-capa-${id}`;
  const loaded = useRef(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      if (Array.isArray(saved) && saved.length >= 1 && saved.length <= 3) setSlots(saved.map((x) => ({ ...EMPTY, ...x })));
    } catch { /* ignora */ }
    loaded.current = true;
  }, [key]);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      sessionStorage.setItem(key, JSON.stringify(slots.map(({ file: _f, ...rest }) => rest)));
    } catch { /* cheio: segue sem guardar */ }
  }, [key, slots]);

  const edit = (i: number, patch: Partial<Slot>) => setSlots((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const resize = (n: number) => setSlots((s) => Array.from({ length: n }, (_, i) => s[i] ?? { ...EMPTY }));
  const ready = slots.every((p) => src(p));
  const missingCredit = slots.some((p) => src(p) && !p.c.trim());

  // O tipo do arquivo aqui é só ajuda visual; quem valida de verdade é o sharp no servidor (reprocessa os pixels).
  async function onFile(i: number, f?: File) {
    if (!f) return;
    let small: File;
    try {
      small = await shrink(f);
    } catch {
      alert('Não consegui abrir esse arquivo como imagem. Tente JPG, PNG ou WebP.');
      return;
    }
    const dataUrl = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(small); });
    edit(i, { file: small, preview: dataUrl, u: '', c: slots[i].c || 'Arquivo enviado pela redação', s: '' });
  }

  // O FormData é montado na hora: leva o arquivo já reduzido e escolhe a ação certa.
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    sessionStorage.removeItem(key);
    const fd = new FormData();
    fd.set('id', String(id));
    if (!r2) {
      // Sem R2: 1 imagem vira capa direta; 2-3 usam a montagem sob demanda (/capa-montada), sem recorte.
      if (slots.length === 1) {
        const p = slots[0];
        Object.entries({ cover_url: p.u, cover_credit: p.c, cover_license: p.l, cover_source_url: p.s }).forEach(([k, v]) => fd.set(k, v));
        return setCover(fd);
      }
      slots.forEach((p) => fd.append('pick', JSON.stringify({ u: p.u, c: p.c, l: p.l, s: p.s })));
      return setMontage(fd);
    }
    fd.set('n', String(slots.length));
    slots.forEach((p, i) => {
      Object.entries({ u: p.u, c: p.c, l: p.l, s: p.s, x: String(p.x), y: String(p.y), z: String(p.z) }).forEach(([k, v]) => fd.set(`${k}${i}`, v));
      if (p.file) fd.set(`f${i}`, p.file);
      else if (p.preview) fd.set(`f${i}`, new File([dataUrlBlob(p.preview)], 'capa.jpg', { type: 'image/jpeg' }));
    });
    return setComposite(fd);
  }

  return (
    <section className="adm-card" id="capa">
      <h2>Capa</h2>
      {erro && <p className="adm-error" role="alert">Não troquei a capa: {erro}</p>}
      <div className="adm-cover-now">
        {current ? <img src={current.url} alt="Capa atual" /> : <span className="adm-warn">Matéria sem capa.</span>}
        {current && <small>Atual · {current.credit || 'sem crédito'}</small>}
      </div>
      {r2 && <FuseButton id={id} picks={slots.filter((p) => p.u && p.c).map((p) => ({ u: p.u, c: p.c, l: p.l, s: p.s }))} />}

      <details className="adm-acc">
        <summary>Gerar ilustração com IA (a partir do texto)</summary>
        {aiReady ? <AiCoverForm id={id} /> : <p className="adm-hint">Falta configurar as chaves da NVIDIA e do R2 na Vercel.</p>}
      </details>
      <ArtDirector id={id} r2={r2} options={groups.flatMap((g) => g.items).filter((c) => c.cover_credit)} />

      <details className="adm-acc" open>
        <summary>Montar capa: 1 imagem ou tela dividida, com recorte</summary>
        <div className="adm-seg" role="tablist">
          {[1, 2, 3].map((n) => (
            <button key={n} type="button" role="tab" aria-selected={slots.length === n} className={slots.length === n ? 'is-on' : ''} onClick={() => resize(n)}>
              {n === 1 ? '1 imagem' : `Dividir em ${n}`}
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="adm-split">
          <div className="adm-split-preview">
            {slicesOf(slots.length).map((a, i) => (
              <div key={i} className="adm-crop" style={{ left: `${(a.left / CW) * 100}%`, width: `${(a.width / CW) * 100}%` }}>
                {src(slots[i]) ? <CropSlot p={slots[i]} sw={a.width} alt={`Imagem ${i + 1}`} /> : <span>Imagem {i + 1}</span>}
              </div>
            ))}
          </div>
          <div className="adm-slots" style={{ gridTemplateColumns: `repeat(${slots.length}, 1fr)` }}>
            {slots.map((p, i) => (
              <fieldset key={i} className="adm-slot">
                <legend>Imagem {i + 1}</legend>
                <input type="url" placeholder="https://… link da imagem" value={p.preview ? '' : p.u} disabled={Boolean(p.preview)}
                  onChange={(e) => edit(i, { u: e.target.value, file: undefined, preview: undefined })} />
                {r2 && (
                  <label className="adm-file">ou enviar do computador
                    <input type="file" accept="image/*" onChange={(e) => onFile(i, e.target.files?.[0])} />
                  </label>
                )}
                <input placeholder="Crédito (obrigatório)" value={p.c} onChange={(e) => edit(i, { c: e.target.value })} />
                <input placeholder="Licença" value={p.l} onChange={(e) => edit(i, { l: e.target.value })} />
                {r2 && src(p) && (
                  <div className="adm-sliders">
                    <label>Horizontal <input type="range" min={0} max={100} value={p.x} onChange={(e) => edit(i, { x: Number(e.target.value) })} /></label>
                    <label>Vertical <input type="range" min={0} max={100} value={p.y} onChange={(e) => edit(i, { y: Number(e.target.value) })} /></label>
                    <label>Zoom <input type="range" min={1} max={3} step={0.05} value={p.z} onChange={(e) => edit(i, { z: Number(e.target.value) })} /></label>
                  </div>
                )}
                {src(p) && <button type="button" className="adm-link" onClick={() => edit(i, { ...EMPTY })}>Limpar</button>}
              </fieldset>
            ))}
          </div>
          <div className="adm-actions adm-left">
            <button className="adm-btn adm-approve" disabled={busy || !ready || missingCredit}>{busy ? 'Salvando…' : 'Salvar capa'}</button>
            {!ready && <small>Preencha todas as imagens (busca abaixo, link ou arquivo).</small>}
            {missingCredit && <small>Falta crédito em alguma imagem.</small>}
            {!r2 && <small>Recorte e envio de arquivo ficam disponíveis quando o R2 estiver configurado na Vercel.</small>}
          </div>
        </form>

      <form method="get" action={`/admin/posts/${id}`} className="adm-search">
        <input type="hidden" name="aba" value="capa" />
        <input name="q" type="search" defaultValue={q} placeholder="Palavras-chave: jogo, filme, série… (vários: A + B)" />
        <button className="adm-btn">Buscar imagens</button>
      </form>
      <p className="adm-hint">Busquei pelas palavras-chave do assunto; ajuste se precisar. Para dividir a tela entre dois assuntos, busque &quot;A + B&quot;.</p>

      {/* Acordeão por fonte: abre só a primeira com resultado; vazias e com erro vão para o fim. */}
      {[...groups].sort((a, b) => Number(!a.items.length) - Number(!b.items.length)).map((g, gi) => (
        <SourceGroup key={g.source} g={g} open={gi === 0 && g.items.length > 0} slots={slots}
          pick={(i, c) => edit(i, { ...EMPTY, u: c.cover_url, c: c.cover_credit, l: c.cover_license, s: c.cover_source_url ?? '' })} />
      ))}
      </details>
    </section>
  );
}
