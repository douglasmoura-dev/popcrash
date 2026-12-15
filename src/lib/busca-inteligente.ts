// Tipos da busca inteligente (#271). A lógica fica em scripts/busca.mjs para o eval rodar no container do worker
// (que só tem scripts/) com as matérias reais.
import type { Sql } from 'postgres';
import * as busca from '../../scripts/busca.mjs';

type Block = Record<string, unknown>;
export type Intencao = 'estreias' | 'comparar' | 'gratis' | 'maratona' | 'cronologia' | 'lista';
export type Pergunta = { intencao: Intencao; termos: string[]; entidades: string[]; ano?: string; nicho?: string };
export type PostBusca = { id: number; title: string; slug: string; excerpt?: string | null; content?: string | null; created_at?: string | Date; niche?: string | null };
export type LinhaBusca = PostBusca & { cover_url: string | null; niche: string | null; created_at: string | Date };
export type Fonte = { slug: string; title: string };
export type Resposta = { titulo: string; block: Block; fontes: Fonte[] } | null;

export const interpretar = busca.interpretar as (q: string) => Pergunta;
export const tsQueries = busca.tsQueries as (p: Pergunta) => { e: string; ou: string } | null;
export const responder = busca.responder as (p: Pergunta, posts: PostBusca[]) => Resposta;
export const buscar = busca.buscar as (sql: Sql, q: string, p?: Pergunta) => Promise<LinhaBusca[]>;
