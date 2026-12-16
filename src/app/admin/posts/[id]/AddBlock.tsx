'use client';

import { useState } from 'react';

type Item = { name: string; rotulo: string; exemplo: unknown };

// "Adicionar bloco" (catálogo A2UI): escolhe o tipo, edita o exemplo e grava depois do parágrafo escolhido.
export function AddBlock({ id, version, total, catalogo, action }: {
  id: number; version: string; total: number; catalogo: Item[]; action: (f: FormData) => void | Promise<void>;
}) {
  const [name, setName] = useState('');
  const [json, setJson] = useState('');
  const pick = (n: string) => {
    setName(n);
    const it = catalogo.find((c) => c.name === n);
    setJson(it ? JSON.stringify(it.exemplo, null, 2) : '');
  };
  return (
    <details className="adm-addblock" open={!!name}>
      <summary className="adm-btn">+ Adicionar bloco</summary>
      <form action={action}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="version" value={version} />
        <input type="hidden" name="op" value="add" />
        <label>Tipo de bloco{' '}
          <select value={name} onChange={(e) => pick(e.target.value)} required>
            <option value="">Escolha…</option>
            {catalogo.map((c) => <option key={c.name} value={c.name}>{c.rotulo} ({c.name})</option>)}
          </select>
        </label>
        {name && <>
          <label className="adm-addblock-json">Conteúdo (troque os textos do exemplo pelos da matéria)
            <textarea name="value" value={json} onChange={(e) => setJson(e.target.value)} rows={14} spellCheck={false} required />
          </label>
          <label>Depois do parágrafo{' '}
            <input name="apos" type="number" min={0} max={total} defaultValue={Math.min(2, total)} required />
          </label>
          <button className="adm-btn adm-approve">Adicionar na matéria</button>
        </>}
      </form>
    </details>
  );
}
