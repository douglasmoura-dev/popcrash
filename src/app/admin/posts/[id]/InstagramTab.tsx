'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { chamar } from '@/lib/admin-call';
import { MAX_FOTOS, MAX_LEGENDA, legendaPadrao, type Enquadrar, type FotoIG } from '@/lib/instagram-core';
import { publicarAgoraAction, salvarSelecaoAction } from '../../instagram/actions';

export type Candidata = FotoIG & { rotulo: string };
type Props = {
  id: number;
  publicada: boolean;
  conectada: boolean;
  username: string | null;
  candidatas: Candidata[];
  inicial: { ativo: boolean; fotos: FotoIG[]; enquadrar: Enquadrar; legenda: string };
  estado: string;
  permalink: string | null;
  erro: string | null;
};

// Aba Instagram da matéria: escolhe se vai, quais fotos (1 = foto única, 2+ = carrossel, na ordem do clique),
// como enquadrar no 4:5 e a legenda. A prévia mostra como fica no feed antes de publicar.
export function InstagramTab(p: Props & { base: { title: string; excerpt: string; niche: string } }) {
  const router = useRouter();
  const [ativo, setAtivo] = useState(p.inicial.ativo);
  const [fotos, setFotos] = useState<FotoIG[]>(p.inicial.fotos.length ? p.inicial.fotos : p.candidatas.slice(0, 1));
  const [enquadrar, setEnquadrar] = useState<Enquadrar>(p.inicial.enquadrar);
  const [legenda, setLegenda] = useState(p.inicial.legenda);
  const [legendaMexida, setLegendaMexida] = useState(!!p.inicial.legenda);
  const [slide, setSlide] = useState(0);
  const [busy, setBusy] = useState(false);
  const [aviso, setAviso] = useState('');

  const legendaFinal = legendaMexida ? legenda : legendaPadrao(p.base, fotos);

  function alternar(c: Candidata) {
    setFotos((atual) => {
      const tem = atual.some((f) => f.url === c.url);
      const novo = tem ? atual.filter((f) => f.url !== c.url) : atual.length >= MAX_FOTOS ? atual : [...atual, { url: c.url, credito: c.credito }];
      setSlide((s) => Math.min(s, Math.max(0, novo.length - 1)));
      return novo;
    });
  }
  function mover(i: number, d: -1 | 1) {
    setFotos((atual) => {
      const j = i + d;
      if (j < 0 || j >= atual.length) return atual;
      const novo = [...atual];
      [novo[i], novo[j]] = [novo[j], novo[i]];
      return novo;
    });
  }

  async function salvar(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setAviso('');
    try {
      const r = await chamar(() => salvarSelecaoAction(p.id, { ativo, fotos, enquadrar, legenda: legendaFinal }), 20_000, 'Demorou demais. Tente de novo.');
      if ('error' in r) return setAviso(r.error);
      setAviso(ativo ? (p.publicada ? 'Salvo. Use "Publicar agora" para mandar.' : 'Salvo. Sai no Instagram quando você aprovar a matéria.') : 'Salvo. Esta matéria não vai para o Instagram.');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function publicarAgora(forcar: boolean) {
    setBusy(true);
    setAviso('Salvando e publicando… pode levar até 1 minuto.');
    try {
      const s = await chamar(() => salvarSelecaoAction(p.id, { ativo: true, fotos, enquadrar, legenda: legendaFinal }), 20_000, 'Demorou demais. Tente de novo.');
      if ('error' in s) return setAviso(s.error);
      setAtivo(true);
      const r = await chamar(() => publicarAgoraAction(p.id, forcar), 90_000, 'O Instagram está demorando. Veja o perfil antes de tentar de novo.');
      setAviso('error' in r ? r.error : 'Publicado no Instagram!');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const atual = fotos[slide];
  const ordem = (url: string) => fotos.findIndex((f) => f.url === url);

  return (
    <section className="adm-ig">
      <div className="adm-ig-editor">
        {!p.conectada && <p className="adm-warn">O Instagram ainda não está conectado. Dá para escolher agora; conecte em <a href="/admin/instagram">Instagram</a> antes de aprovar.</p>}
        <label className="adm-ig-switch">
          <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
          <span><strong>Vai para o Instagram</strong> {p.publicada ? '' : '(sai quando você aprovar)'}</span>
        </label>
        {p.estado === 'publicado' && (
          <p className="adm-ok">Já está no Instagram{p.permalink && <> · <a href={p.permalink} target="_blank" rel="noopener noreferrer">ver post ↗</a></>}</p>
        )}
        {p.estado === 'erro' && p.erro && <p className="adm-error">Última tentativa falhou: {p.erro}</p>}

        <h3>Fotos <small>{fotos.length}/{MAX_FOTOS} · {fotos.length > 1 ? 'carrossel' : 'foto única'} · clique para pôr ou tirar</small></h3>
        {!p.candidatas.length && <p className="adm-empty">A matéria não tem fotos. Ponha uma capa antes.</p>}
        <ul className="adm-ig-grid">
          {p.candidatas.map((c) => {
            const n = ordem(c.url);
            return (
              <li key={c.url}>
                <button type="button" className={n >= 0 ? 'is-on' : ''} onClick={() => alternar(c)} title={c.credito || 'sem crédito'}>
                  <img src={c.url} alt="" loading="lazy" />
                  {n >= 0 && <b>{n + 1}</b>}
                  <span>{c.rotulo}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {fotos.length > 1 && (
          <ol className="adm-ig-ordem">
            {fotos.map((f, i) => (
              <li key={f.url}>
                <img src={f.url} alt="" />
                <button type="button" className="adm-link" disabled={i === 0} onClick={() => mover(i, -1)} aria-label="Mover para antes">◀</button>
                <button type="button" className="adm-link" disabled={i === fotos.length - 1} onClick={() => mover(i, 1)} aria-label="Mover para depois">▶</button>
              </li>
            ))}
          </ol>
        )}

        <h3>Enquadramento <small>o Instagram mostra em 4:5 (1080×1350)</small></h3>
        <div className="adm-ig-modos">
          <label><input type="radio" name="enq" checked={enquadrar === 'preencher'} onChange={() => setEnquadrar('preencher')} /> Preencher (recorta as bordas)</label>
          <label><input type="radio" name="enq" checked={enquadrar === 'inteira'} onChange={() => setEnquadrar('inteira')} /> Foto inteira (fundo desfocado)</label>
        </div>

        <h3>Legenda <small>{legendaFinal.length}/{MAX_LEGENDA}</small></h3>
        <textarea
          className="adm-ig-legenda"
          rows={9}
          maxLength={MAX_LEGENDA}
          value={legendaFinal}
          onChange={(e) => { setLegendaMexida(true); setLegenda(e.target.value); }}
        />
        {legendaMexida && <button type="button" className="adm-link" onClick={() => { setLegendaMexida(false); setLegenda(''); }}>Voltar para a legenda automática</button>}

        <div className="adm-actions" style={{ justifyContent: 'flex-start', marginTop: 16 }}>
          <button type="button" className="adm-btn adm-primary" disabled={busy} onClick={() => salvar()}>Salvar</button>
          {p.publicada && p.conectada && p.estado !== 'publicado' && (
            <button type="button" className="adm-btn adm-approve" disabled={busy || !fotos.length} onClick={() => publicarAgora(false)}>Publicar agora no Instagram</button>
          )}
          {p.publicada && p.conectada && p.estado === 'publicado' && (
            <button type="button" className="adm-btn" disabled={busy || !fotos.length} onClick={() => { if (window.confirm('Já está no Instagram. Publicar outra vez?')) publicarAgora(true); }}>Publicar de novo</button>
          )}
        </div>
        {aviso && <p className="adm-meta" role="status">{aviso}</p>}
      </div>

      <aside className="adm-ig-preview" aria-label="Prévia no Instagram">
        <div className="adm-ig-phone">
          <header><span className="adm-ig-avatar" /> <strong>{p.username || 'popcrashbr'}</strong></header>
          <div className={`adm-ig-midia is-${enquadrar}`}>
            {atual ? (
              <>
                {enquadrar === 'inteira' && <img className="adm-ig-fundo" src={atual.url} alt="" />}
                <img className="adm-ig-foto" src={atual.url} alt="" />
                {fotos.length > 1 && (
                  <>
                    <span className="adm-ig-contador">{slide + 1}/{fotos.length}</span>
                    {slide > 0 && <button type="button" className="adm-ig-seta is-esq" onClick={() => setSlide(slide - 1)} aria-label="Anterior">‹</button>}
                    {slide < fotos.length - 1 && <button type="button" className="adm-ig-seta is-dir" onClick={() => setSlide(slide + 1)} aria-label="Próxima">›</button>}
                  </>
                )}
              </>
            ) : <span className="adm-ig-vazio">sem foto</span>}
          </div>
          {fotos.length > 1 && <div className="adm-ig-dots">{fotos.map((f, i) => <i key={f.url} className={i === slide ? 'is-on' : ''} />)}</div>}
          <p className="adm-ig-texto"><strong>{p.username || 'popcrashbr'}</strong> {legendaFinal}</p>
        </div>
      </aside>
    </section>
  );
}

