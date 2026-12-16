'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { buscarFotosElenco, opcoesFotoPessoa, salvarFotoPessoa } from '../../actions';
import { chamar } from '@/lib/admin-call';

const FOTOS_CLIENTE_MS = 45_000;
const DEMOROU = 'A busca demorou demais. Tente de novo.';

type Foto = { url: string; credito: string; pagina: string; licenca?: string; legenda?: string };
export type Pessoa = { nome: string; foto?: string };

const iniciais = (nome: string) => nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

// Fotos das pessoas de um bloco Elenco (Douglas, 16/12): "Buscar todas" acha a foto certa de quem está sem;
// "Buscar foto" mostra as opções (TMDB e Commons) de uma pessoa e o editor escolhe. Grava na hora.
export function ElencoFotos({ id, version, index, pessoas, onClose }: {
  id: number; version: string; index: number; pessoas: Pessoa[]; onClose: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [aviso, setAviso] = useState('');
  const [aberto, setAberto] = useState<number | null>(null);
  const [opcoes, setOpcoes] = useState<Foto[] | null>(null);
  const pedido = useRef<number | null>(null);

  async function rodar(fn: () => Promise<{ error: string } | object>, ok: (r: never) => string) {
    setBusy(true);
    setAviso('');
    try {
      const r = await chamar(fn, FOTOS_CLIENTE_MS, DEMOROU);
      if ('error' in r) return setAviso(r.error);
      setAviso(ok(r as never));
      router.refresh();
    } finally {
      setBusy(false);
    }
  }
  const todas = () => rodar(() => buscarFotosElenco(id, version, index),
    (r: { achadas: number; faltam: number }) => (r.achadas ? `Achei ${r.achadas} foto(s).` : 'Não achei foto certa para ninguém.') + (r.faltam ? ` Faltam ${r.faltam}: use "Buscar foto" em cada um.` : ''));
  async function buscar(k: number) {
    setAberto(k);
    setOpcoes(null);
    setAviso('');
    pedido.current = k;
    const r = await chamar(() => opcoesFotoPessoa(pessoas[k].nome), FOTOS_CLIENTE_MS, DEMOROU);
    if (pedido.current !== k) return; // já pediu outra pessoa: resposta velha não aparece
    if ('error' in r) return setAviso(r.error);
    setOpcoes(r.opcoes);
  }
  const escolher = (k: number, foto: Foto | null) => rodar(() => salvarFotoPessoa(id, version, index, k, foto), () => {
    setAberto(null);
    return foto ? 'Foto salva.' : 'Foto tirada.';
  });

  return (
    <div className="bs-modal" role="dialog" aria-modal="true" aria-label="Fotos do elenco">
      <div className="bs-modal-box">
        <h3>Fotos do elenco</h3>
        <p className="bs-ajuda">As fotos vêm do TMDB ou do Wikimedia Commons, com crédito. Quem fica sem foto aparece com as iniciais.</p>
        <div className="adm-actions">
          <button type="button" className="adm-btn adm-approve" disabled={busy} onClick={todas}>{busy ? 'Buscando…' : 'Buscar fotos de todos'}</button>
        </div>
        {aviso && <p className="bs-ajuda" role="status">{aviso}</p>}
        <ul className="bs-pessoas">
          {pessoas.map((p, k) => (
            <li key={k}>
              <div className="bs-pessoa">
                {p.foto ? <img src={p.foto} alt={p.nome} /> : <span className="bs-iniciais">{iniciais(p.nome)}</span>}
                <strong>{p.nome}</strong>
                <button type="button" className="adm-btn" disabled={busy} onClick={() => buscar(k)}>Buscar foto</button>
                {p.foto && <button type="button" className="adm-link" disabled={busy} onClick={() => escolher(k, null)}>Tirar</button>}
              </div>
              {aberto === k && (
                <div className="bs-opcoes">
                  {!opcoes && !aviso && <p className="bs-ajuda">Procurando…</p>}
                  {opcoes && !opcoes.length && <p className="bs-ajuda">Nenhuma foto com licença encontrada para esse nome.</p>}
                  {opcoes?.map((o) => (
                    <button key={o.url} type="button" className="bs-opcao" disabled={busy} onClick={() => escolher(k, o)} title={o.legenda}>
                      <img src={o.url} alt="" loading="lazy" />
                      <small>{o.legenda || o.credito}</small>
                    </button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
        <div className="adm-actions">
          <button type="button" className="adm-btn" onClick={onClose}>Fechar</button>
        </div>
      </div>
    </div>
  );
}
