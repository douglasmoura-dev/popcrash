'use client';

import Form from 'next/form';
import { useEffect } from 'react';
import type { Filtros as F } from '@/lib/admin-filtros';

type Opcao = { key: string; label: string };
type Campo = { nome: 'd' | 'f' | 'ig' | 'o'; rotulo: string; opcoes: readonly Opcao[] };

// Busca + seletores. Trocar um seletor já aplica; a categoria (chips) e a fila seguem junto.
export function Filtros({ filtros, campos, cookie }: { filtros: F; campos: Campo[]; cookie: string }) {
  const { s, n, q } = filtros;
  const lista = new URLSearchParams(Object.entries(filtros).map(([k, v]) => [k, String(v)])).toString();
  // Lembra a lista atual (cookie de sessão) para a matéria aberta voltar e seguir nos mesmos filtros.
  useEffect(() => {
    document.cookie = `${cookie}=${encodeURIComponent(lista)}; path=/; SameSite=Strict${location.protocol === 'https:' ? '; Secure' : ''}`;
  }, [cookie, lista]);
  return (
    <Form
      key={lista}
      action="/admin"
      className="adm-filtros"
      role="search"
      onChange={(e) => { if (e.target instanceof HTMLSelectElement) e.currentTarget.requestSubmit(); }}
    >
      <input type="hidden" name="s" value={s} />
      {n && <input type="hidden" name="n" value={n} />}
      <input name="q" type="search" defaultValue={q} placeholder="Buscar pelo título" aria-label="Buscar pelo título" maxLength={100} />
      {campos.map((c) => (
        <select key={c.nome} name={c.nome} defaultValue={filtros[c.nome]} aria-label={c.rotulo} className={filtros[c.nome] ? 'is-on' : ''}>
          {c.opcoes.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
      ))}
      <noscript><button className="adm-btn">Filtrar</button></noscript>
    </Form>
  );
}
