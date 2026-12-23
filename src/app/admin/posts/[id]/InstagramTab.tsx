'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { chamar } from '@/lib/admin-call';
import { ehReel, ehVideo, MAX_FOTOS, MAX_LEGENDA, legendaPadrao, semVoz, type Enquadrar, type FotoIG } from '@/lib/instagram-core';
import { publicarAgoraAction, salvarSelecaoAction } from '../../instagram/actions';

export type Candidata = FotoIG & { rotulo: string };
type Props = {
  id: number;
  publicada: boolean;
  conectada: boolean;
  username: string | null;
  candidatas: Candidata[];
  inicial: { ativo: boolean; fotos: FotoIG[]; enquadrar: Enquadrar; legenda: string };
  base: { title: string; excerpt: string; niche: string };
  estado: string;
  permalink: string | null;
  erro: string | null;
};

const DEMOROU = 'Demorou demais. Tente de novo.';

// Põe ou tira a foto (a ordem do clique é a ordem do carrossel).
function alternarFoto(atual: FotoIG[], c: Candidata): FotoIG[] {
  if (atual.some((f) => f.url === c.url)) return atual.filter((f) => f.url !== c.url);
  // O Reel vai sozinho: escolher o vídeo tira as fotos, e escolher foto tira o vídeo.
  if (ehVideo(c.url) || ehReel({ fotos: atual })) return [{ url: c.url, credito: c.credito }];
  return atual.length >= MAX_FOTOS ? atual : [...atual, { url: c.url, credito: c.credito }];
}
function moverFoto(atual: FotoIG[], i: number, d: -1 | 1): FotoIG[] {
  const j = i + d;
  if (j < 0 || j >= atual.length) return atual;
  const novo = [...atual];
  [novo[i], novo[j]] = [novo[j], novo[i]];
  return novo;
}
function avisoSalvo(ativo: boolean, publicada: boolean) {
  if (!ativo) return 'Salvo. Esta matéria não vai para o Instagram.';
  return publicada ? 'Salvo. Use "Publicar agora" para mandar.' : 'Salvo. Sai no Instagram quando você aprovar a matéria.';
}

// Aba Instagram da matéria: escolhe se vai, quais fotos (1 = foto única, 2+ = carrossel), o enquadramento 4:5 e a legenda,
// com a prévia de como fica no feed antes de publicar.
export function InstagramTab(p: Props) {
  const router = useRouter();
  const [ativo, setAtivo] = useState(p.inicial.ativo);
  const [fotos, setFotos] = useState<FotoIG[]>(p.inicial.fotos.length ? p.inicial.fotos : p.candidatas.slice(0, 1));
  const [enquadrar, setEnquadrar] = useState<Enquadrar>(p.inicial.enquadrar);
  const [legendaEditada, setLegendaEditada] = useState<string | null>(p.inicial.legenda || null);
  const [busy, setBusy] = useState(false);
  const [aviso, setAviso] = useState('');
  const legenda = legendaEditada ?? legendaPadrao(p.base, fotos);
  const dados = (on: boolean) => ({ ativo: on, fotos, enquadrar, legenda });

  async function rodar(fn: () => Promise<string>) {
    setBusy(true);
    try {
      setAviso(await fn());
      router.refresh();
    } finally {
      setBusy(false);
    }
  }
  const salvar = () => rodar(async () => {
    const r = await chamar(() => salvarSelecaoAction(p.id, dados(ativo)), 20_000, DEMOROU);
    return 'error' in r ? r.error : avisoSalvo(ativo, p.publicada);
  });
  const publicarAgora = (forcar: boolean) => rodar(async () => {
    setAviso('Salvando e publicando… pode levar até 1 minuto.');
    const s = await chamar(() => salvarSelecaoAction(p.id, dados(true)), 20_000, DEMOROU);
    if ('error' in s) return s.error;
    setAtivo(true);
    const r = await chamar(() => publicarAgoraAction(p.id, forcar), 90_000, 'O Instagram está demorando. Veja o perfil antes de tentar de novo.');
    return 'error' in r ? r.error : 'Publicado no Instagram!';
  });

  return (
    <section className="adm-ig">
      <div className="adm-ig-editor">
        <Situacao p={p} ativo={ativo} onAtivo={setAtivo} />
        <Fotos candidatas={p.candidatas} fotos={fotos} onFotos={setFotos} />
        {fotos.some((f) => semVoz(f.url)) && <FaltaVoz url={fotos[0].url} />}
        {!ehReel({ fotos }) && <Enquadramento valor={enquadrar} onChange={setEnquadrar} />}
        <Legenda texto={legenda} editada={legendaEditada !== null} onChange={setLegendaEditada} />
        <Acoes p={p} busy={busy} semFotos={!fotos.length || fotos.some((f) => semVoz(f.url))} onSalvar={salvar} onPublicar={publicarAgora} />
        {aviso && <p className="adm-meta" role="status">{aviso}</p>}
      </div>
      <Previa username={p.username} fotos={fotos} enquadrar={enquadrar} legenda={legenda} />
    </section>
  );
}

function Situacao({ p, ativo, onAtivo }: { p: Props; ativo: boolean; onAtivo: (v: boolean) => void }) {
  return (
    <>
      {!p.conectada && <p className="adm-warn">O Instagram ainda não está conectado. Dá para escolher agora; conecte em <a href="/admin/instagram">Instagram</a> antes de aprovar.</p>}
      <label className="adm-ig-switch">
        <input type="checkbox" checked={ativo} onChange={(e) => onAtivo(e.target.checked)} />
        <span><strong>Vai para o Instagram</strong> {p.publicada ? '' : '(sai quando você aprovar)'}</span>
      </label>
      {p.estado === 'publicado' && <p className="adm-ok">Já está no Instagram{p.permalink && <> · <a href={p.permalink} target="_blank" rel="noopener noreferrer">ver post ↗</a></>}</p>}
      {p.estado === 'erro' && p.erro && <p className="adm-error">Última tentativa falhou: {p.erro}</p>}
    </>
  );
}

function Fotos({ candidatas, fotos, onFotos }: { candidatas: Candidata[]; fotos: FotoIG[]; onFotos: (f: FotoIG[]) => void }) {
  const ordem = (url: string) => fotos.findIndex((f) => f.url === url);
  return (
    <>
      <h3>Fotos <small>{fotos.length}/{MAX_FOTOS} · {ehReel({ fotos }) ? 'Reel' : fotos.length > 1 ? 'carrossel' : 'foto única'} · clique para pôr ou tirar</small></h3>
      {!candidatas.length && <p className="adm-empty">A matéria não tem fotos. Ponha uma capa antes.</p>}
      <ul className="adm-ig-grid">
        {candidatas.map((c) => <FotoOpcao key={c.url} c={c} n={ordem(c.url)} onClick={() => onFotos(alternarFoto(fotos, c))} />)}
      </ul>
      {fotos.length > 1 && <Ordem fotos={fotos} onFotos={onFotos} />}
    </>
  );
}

// Vídeo do gerador: falta narrar no Muse com a voz Aria.
function FaltaVoz({ url }: { url: string }) {
  return (
    <p className="adm-warn">Este vídeo está sem voz e não pode ser publicado daqui. Narre no Muse com a Aria:{' '}
      <a href={url} target="_blank" rel="noopener noreferrer">vídeo ↗</a> · <a href={url.replace(/\.mp4$/, '.txt')} target="_blank" rel="noopener noreferrer">texto por cena ↗</a></p>
  );
}

function Ordem({ fotos, onFotos }: { fotos: FotoIG[]; onFotos: (f: FotoIG[]) => void }) {
  return (
    <ol className="adm-ig-ordem">
      {fotos.map((f, i) => (
        <li key={f.url}>
          <img src={f.url} alt="" />
          <button type="button" className="adm-link" disabled={i === 0} onClick={() => onFotos(moverFoto(fotos, i, -1))} aria-label="Mover para antes">◀</button>
          <button type="button" className="adm-link" disabled={i === fotos.length - 1} onClick={() => onFotos(moverFoto(fotos, i, 1))} aria-label="Mover para depois">▶</button>
        </li>
      ))}
    </ol>
  );
}

function FotoOpcao({ c, n, onClick }: { c: Candidata; n: number; onClick: () => void }) {
  return (
    <li>
      <button type="button" className={n >= 0 ? 'is-on' : ''} onClick={onClick} title={c.credito || 'sem crédito'}>
        {ehVideo(c.url) ? <video src={c.url} muted playsInline preload="metadata" /> : <img src={c.url} alt="" loading="lazy" />}
        {n >= 0 && <b>{n + 1}</b>}
        <span>{c.rotulo}</span>
      </button>
    </li>
  );
}

function Enquadramento({ valor, onChange }: { valor: Enquadrar; onChange: (v: Enquadrar) => void }) {
  return (
    <>
      <h3>Enquadramento <small>o Instagram mostra em 4:5 (1080×1350)</small></h3>
      <div className="adm-ig-modos">
        <label><input type="radio" name="enq" checked={valor === 'preencher'} onChange={() => onChange('preencher')} /> Preencher (recorta as bordas)</label>
        <label><input type="radio" name="enq" checked={valor === 'inteira'} onChange={() => onChange('inteira')} /> Foto inteira (fundo desfocado)</label>
      </div>
    </>
  );
}

function Legenda({ texto, editada, onChange }: { texto: string; editada: boolean; onChange: (v: string | null) => void }) {
  return (
    <>
      <h3>Legenda <small>{texto.length}/{MAX_LEGENDA}</small></h3>
      <textarea className="adm-ig-legenda" rows={9} maxLength={MAX_LEGENDA} value={texto} onChange={(e) => onChange(e.target.value)} />
      {editada && <button type="button" className="adm-link" onClick={() => onChange(null)}>Voltar para a legenda automática</button>}
    </>
  );
}

function Acoes({ p, busy, semFotos, onSalvar, onPublicar }: { p: Props; busy: boolean; semFotos: boolean; onSalvar: () => void; onPublicar: (forcar: boolean) => void }) {
  const podePublicar = p.publicada && p.conectada;
  const jaFoi = p.estado === 'publicado';
  const deNovo = () => { if (window.confirm('Já está no Instagram. Publicar outra vez?')) onPublicar(true); };
  return (
    <div className="adm-actions" style={{ justifyContent: 'flex-start', marginTop: 16 }}>
      <button type="button" className="adm-btn adm-primary" disabled={busy} onClick={onSalvar}>Salvar</button>
      {podePublicar && !jaFoi && <button type="button" className="adm-btn adm-approve" disabled={busy || semFotos} onClick={() => onPublicar(false)}>Publicar agora no Instagram</button>}
      {podePublicar && jaFoi && <button type="button" className="adm-btn" disabled={busy || semFotos} onClick={deNovo}>Publicar de novo</button>}
    </div>
  );
}

// Prévia estilo feed: 4:5, setas e pontinhos do carrossel, legenda embaixo.
function Previa({ username, fotos, enquadrar, legenda }: { username: string | null; fotos: FotoIG[]; enquadrar: Enquadrar; legenda: string }) {
  const [slide, setSlide] = useState(0);
  const i = Math.min(slide, Math.max(0, fotos.length - 1));
  const nome = username || 'popcrashbr';
  return (
    <aside className="adm-ig-preview" aria-label="Prévia no Instagram">
      <div className="adm-ig-phone">
        <header><span className="adm-ig-avatar" /> <strong>{nome}</strong></header>
        <div className={ehReel({ fotos }) ? 'adm-ig-midia is-reel' : `adm-ig-midia is-${enquadrar}`}>
          {fotos[i] ? <Slide url={fotos[i].url} inteira={enquadrar === 'inteira'} /> : <span className="adm-ig-vazio">sem foto</span>}
          {fotos.length > 1 && <Setas i={i} total={fotos.length} onIr={setSlide} />}
        </div>
        {fotos.length > 1 && <div className="adm-ig-dots">{fotos.map((f, k) => <i key={f.url} className={k === i ? 'is-on' : ''} />)}</div>}
        <p className="adm-ig-texto"><strong>{nome}</strong> {legenda}</p>
      </div>
    </aside>
  );
}

function Slide({ url, inteira }: { url: string; inteira: boolean }) {
  if (ehVideo(url)) return <video className="adm-ig-foto" src={url} controls playsInline preload="metadata" />;
  return (
    <>
      {inteira && <img className="adm-ig-fundo" src={url} alt="" />}
      <img className="adm-ig-foto" src={url} alt="" />
    </>
  );
}

function Setas({ i, total, onIr }: { i: number; total: number; onIr: (n: number) => void }) {
  return (
    <>
      <span className="adm-ig-contador">{i + 1}/{total}</span>
      {i > 0 && <button type="button" className="adm-ig-seta is-esq" onClick={() => onIr(i - 1)} aria-label="Anterior">‹</button>}
      {i < total - 1 && <button type="button" className="adm-ig-seta is-dir" onClick={() => onIr(i + 1)} aria-label="Próxima">›</button>}
    </>
  );
}
