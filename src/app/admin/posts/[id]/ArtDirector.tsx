'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { approveArt, previewArt, type ArtCard, type ArtPick } from '../../actions';

type Item = { cover_url: string; cover_credit: string; cover_license: string; cover_source_url?: string | null; label?: string };

const KIND_OPTIONS: [string, string][] = [
  ['', 'Pelo nicho'], ['person', 'Pessoa'], ['character', 'Personagem'], ['game', 'Jogo'], ['film', 'Filme'], ['series', 'Série'],
  ['anime', 'Anime'], ['product', 'Produto'], ['company', 'Empresa'], ['event', 'Acontecimento'], ['concept', 'Conceito'],
];
const toPick = (c: Item): ArtPick => ({ u: c.cover_url, c: c.cover_credit, l: c.cover_license, s: c.cover_source_url ?? '' });

// Diretor de arte (#149): escolhe 1 a 3 fotos (ou usa a capa atual), gera as direções editoriais, varia uma
// direção só (regeneração seletiva) e aprova a escolhida. Nada é gravado até clicar em "Usar esta capa".
export function ArtDirector({ id, options, r2 }: { id: number; options: Item[]; r2: boolean }) {
  const router = useRouter();
  const [picks, setPicks] = useState<ArtPick[]>([]);
  const [kind, setKind] = useState('');
  const [cards, setCards] = useState<ArtCard[]>([]);
  // Fotos que geraram as prévias atuais: Aplicar e Outra variação usam estas, não a capa do momento.
  const [used, setUsed] = useState<ArtPick[]>([]);
  const [busy, setBusy] = useState<string>('');
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});

  const toggle = (c: Item) => setPicks((p) => (p.some((x) => x.u === c.cover_url) ? p.filter((x) => x.u !== c.cover_url) : p.length >= 3 ? p : [...p, toPick(c)]));

  async function generate() {
    setBusy('all'); setMsg({});
    const res = await previewArt(id, picks, kind);
    setBusy('');
    if ('error' in res) { setMsg({ error: res.error }); setCards([]); setUsed([]); } else { setCards(res.cards); setUsed(res.picks); }
  }

  async function vary(card: ArtCard) {
    setBusy(card.direction); setMsg({});
    const res = await previewArt(id, used.length ? used : picks, kind, card.direction, card.round + 1);
    setBusy('');
    if ('error' in res) return setMsg({ error: res.error });
    const next = res.cards[0];
    setCards((cs) => cs.map((c) => (c.direction === card.direction ? { ...next, recommended: c.recommended } : c)));
  }

  async function approve(card: ArtCard) {
    setBusy(`ok-${card.direction}`); setMsg({});
    const res = await approveArt(id, used.length ? used : picks, kind, card.direction, card.round);
    setBusy('');
    if ('error' in res) setMsg({ error: res.error }); else { setMsg({ ok: `Capa "${card.label}" aplicada na matéria.` }); router.refresh(); }
  }

  return (
    <details className="adm-acc" id="diretor">
      <summary>Diretor de arte: capas editoriais</summary>
      <p className="adm-hint">
        Sem escolher nada, usa a capa atual. Ou marque até 3 imagens da busca abaixo (com crédito). O motor sugere a direção
        (marcada como recomendada); &quot;Outra variação&quot; refaz só aquela.
      </p>
      {options.length > 0 && (
        <div className="adm-art-picks">
          {options.slice(0, 18).map((c) => {
            const at = picks.findIndex((p) => p.u === c.cover_url);
            return (
              <button key={c.cover_url} type="button" className={`adm-art-pick${at >= 0 ? ' is-picked' : ''}`} onClick={() => toggle(c)}
                title={c.cover_credit} aria-pressed={at >= 0}>
                <img src={c.cover_url} alt={c.label ?? c.cover_credit} loading="lazy" />
                {at >= 0 && <span>{at + 1}</span>}
              </button>
            );
          })}
        </div>
      )}
      <div className="adm-actions adm-left">
        <label className="adm-hint">Assunto principal{' '}
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            {KIND_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <button type="button" className="adm-btn adm-approve" disabled={Boolean(busy)} onClick={generate}>
          {busy === 'all' ? 'Gerando…' : `Gerar direções${picks.length ? ` (${picks.length} imagem${picks.length > 1 ? 's' : ''})` : ' (capa atual ou fotos da matéria)'}`}
        </button>
      </div>
      {msg.error && <p className="adm-error" role="alert">{msg.error}</p>}
      {msg.ok && <p className="adm-ok" role="status">{msg.ok}</p>}
      {cards.length > 0 && (
        <div className="adm-art-grid">
          {cards.map((c) => (
            <figure key={c.direction} className={`adm-art-card${c.recommended ? ' is-rec' : ''}`}>
              {c.img ? <img src={c.img} alt={`Prévia ${c.label}`} /> : <div className="adm-thumb">{c.error}</div>}
              <figcaption>
                <strong>{c.label}</strong>{c.recommended && <em> · recomendada</em>}{c.round > 0 && <small> · variação {c.round}</small>}
                {c.warnings?.map((w) => <small key={w} className="adm-warn-inline">{w}</small>)}
              </figcaption>
              <div className="adm-actions adm-left">
                <button type="button" className="adm-btn" disabled={Boolean(busy) || !c.img} onClick={() => vary(c)}>
                  {busy === c.direction ? 'Refazendo…' : 'Outra variação'}
                </button>
                <button type="button" className="adm-btn adm-approve" disabled={Boolean(busy) || !c.img || !r2} onClick={() => approve(c)}
                  title={r2 ? '' : 'Falta configurar o R2 na Vercel'}>
                  {busy === `ok-${c.direction}` ? 'Aplicando…' : 'Aplicar na matéria'}
                </button>
              </div>
            </figure>
          ))}
        </div>
      )}
    </details>
  );
}
