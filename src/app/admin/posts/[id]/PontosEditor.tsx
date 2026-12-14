'use client';
import { useState, type MouseEvent } from 'react';

// #199: o editor marca onde cada ponto da ImagemAnotada fica na imagem (a IA nunca escreve posição).
// Escolhe o ponto na lista e clica na imagem; coordenadas normalizadas (0 a 1). "Tirar" remove o marcador.
type Ponto = { rotulo: string; x?: number; y?: number };
type Coord = { x: number; y: number } | null;
const r4 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1e4) / 1e4;

export function PontosEditor({ id, version, index, url, alt, pontos, action }: {
  id: number; version: string; index: number; url: string; alt: string; pontos: Ponto[]; action: (form: FormData) => void;
}) {
  const [coords, setCoords] = useState<Coord[]>(pontos.map((p) => (Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x!, y: p.y! } : null)));
  const [atual, setAtual] = useState(0);
  const marcar = (e: MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setCoords((c) => c.map((v, i) => (i === atual ? { x: r4((e.clientX - r.left) / r.width), y: r4((e.clientY - r.top) / r.height) } : v)));
    setAtual((a) => Math.min(a + 1, pontos.length - 1));
  };
  return (
    <form action={action} className="adm-pontos">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="index" value={index} />
      <input type="hidden" name="value" value={JSON.stringify(coords)} />
      <p>Pontos da imagem: escolha o ponto e clique na imagem.</p>
      <div className="adm-pontos-img" onClick={marcar} role="presentation">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={alt} />
        {coords.map((c, i) => (c ? <span key={i} className="adm-ponto" style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%` }}>{i + 1}</span> : null))}
      </div>
      <ol>
        {pontos.map((p, i) => (
          <li key={i}>
            <label><input type="radio" name="ponto-atual" checked={atual === i} onChange={() => setAtual(i)} /> {i + 1}. {p.rotulo}</label>
            {coords[i] ? <> ({coords[i]!.x}, {coords[i]!.y}) <button type="button" className="adm-btn" onClick={() => setCoords((c) => c.map((v, k) => (k === i ? null : v)))}>Tirar</button></> : ' (sem marcador)'}
          </li>
        ))}
      </ol>
      <input type="hidden" name="op" value="pontos" />
      <button className="adm-btn">Salvar pontos</button>
    </form>
  );
}
