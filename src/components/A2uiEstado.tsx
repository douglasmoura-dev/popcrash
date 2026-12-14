'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

// Runtime de estado dos blocos A2UI (#208, docs/a2ui-composicao.md seção 7). Interpreta só o que a superfície
// validada declarou (var/ligacoes): nenhum código vem da IA. Estado só nesta página, isolado por matéria, nada vai
// para o servidor. Sem provider (ex.: /admin, bloco solto) os blocos ficam no valor inicial, como no SSR.
type Valor = number | string;
type Ctx = { vals: Record<string, Valor>; set: (id: string, v: Valor) => void };
const EstadoCtx = createContext<Ctx | null>(null);

export function EstadoProvider({ inicial, children }: { inicial: Record<string, Valor>; children: ReactNode }) {
  const [vals, setVals] = useState(inicial);
  // Só variáveis declaradas: id desconhecido é ignorado.
  const set = useCallback((id: string, v: Valor) => setVals((s) => (Object.hasOwn(s, id) && s[id] !== v ? { ...s, [id]: v } : s)), []);
  const ctx = useMemo(() => ({ vals, set }), [vals, set]);
  return <EstadoCtx.Provider value={ctx}>{children}</EstadoCtx.Provider>;
}

/** Valor atual da variável, ou undefined sem provider ou sem a variável. */
export function useVar(id?: string): Valor | undefined {
  const c = useContext(EstadoCtx);
  return id && c && Object.hasOwn(c.vals, id) ? c.vals[id] : undefined;
}

/** Função para mudar a variável (controles). Sem provider não faz nada. */
export function useSetVar(id?: string) {
  const c = useContext(EstadoCtx);
  return useCallback((v: Valor) => { if (id && c) c.set(id, v); }, [c, id]);
}

/** Publica um valor calculado pelo bloco (ex.: total feito de um checklist) sempre que ele muda. */
export function usePublica(id: string | undefined, valor: Valor) {
  const set = useSetVar(id);
  useEffect(() => { set(valor); }, [set, valor]);
}

/** Todas as variáveis (para blocos com várias ligações, como o Simulador). */
export function EstadoCtxVals(): Record<string, Valor> | undefined {
  return useContext(EstadoCtx)?.vals;
}
