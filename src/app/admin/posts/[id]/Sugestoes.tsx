import { cookies } from 'next/headers';
import { db } from '@/lib/db';
import { SESSION_COOKIE, validSession } from '@/lib/admin-auth';
import { renderBlock } from '@/components/A2uiBlocks';
import { sugerirBlocos } from '../../../../../scripts/sugerir-blocos.mjs';
import { editBlock } from '../../actions';

type Post = Record<string, any>;
const PRAZO_MS = 50_000;

// Uma sugestão por vez no site inteiro (trava do Postgres), com prazo: a página não fica presa na IA.
async function comTrava<T>(fn: () => Promise<T>): Promise<T | 'ocupado'> {
  return db.begin(async (tx) => {
    const [{ got }] = await tx.unsafe("SELECT pg_try_advisory_xact_lock(hashtext('popcrash'), hashtext('admin-sugerir-blocos')) AS got");
    if (!got) return 'ocupado' as const;
    return Promise.race([fn(), new Promise<never>((_, no) => setTimeout(() => no(new Error('a IA demorou demais; tente de novo')), PRAZO_MS))]);
  }) as Promise<T | 'ocupado'>;
}

// Sem os campos internos: o editor vê e edita só o conteúdo do bloco.
const paraEditar = ({ apos, evidencias, fonte, licenca, ...b }: Record<string, unknown>) => b;

export async function Sugestoes({ id, post, parte, pedido }: { id: number; post: Post; parte: number | null; pedido: string }) {
  if (!(await validSession((await cookies()).get(SESSION_COOKIE)?.value))) return null;
  let r: Awaited<ReturnType<typeof sugerirBlocos>> | 'ocupado';
  try {
    r = await comTrava(() => sugerirBlocos(post, { parte, pedido }));
  } catch (e) {
    return <p className="adm-error" role="alert">A IA não conseguiu sugerir: {(e instanceof Error ? e.message : 'erro').slice(0, 200)}</p>;
  }
  if (r === 'ocupado') return <p className="adm-error" role="alert">Já tem uma sugestão sendo gerada. Tente em alguns segundos.</p>;
  if (!r.sugestoes.length) {
    return <p className="adm-empty">A IA propôs {r.propostos} bloco(s), mas nenhum passou na conferência com a matéria e a fonte (ou já existe um do mesmo tipo). Tente outro pedido ou outra parte.</p>;
  }
  const version = String(post.content_version ?? '');
  return (
    <ol className="adm-sugestoes">
      {r.sugestoes.map((b: Record<string, any>, i: number) => (
        <li key={i} className="adm-block">
          <div className="adm-block-head"><strong>{b.component}</strong>{b.titulo && <span>{b.titulo}</span>}
            {Array.isArray(b.evidencias) && b.evidencias.length > 0 && <span className="adm-prov adm-prov-evidencia">Conferido na fonte ({b.evidencias.length})</span>}
          </div>
          <div className="adm-sugestao-preview">{renderBlock(b as never, `s${i}`, true)}</div>
          <form action={editBlock} className="adm-addblock">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="version" value={version} />
            <input type="hidden" name="op" value="add" />
            <details>
              <summary className="adm-link">Ajustar os dados antes</summary>
              <textarea name="value" defaultValue={JSON.stringify(paraEditar(b), null, 2)} rows={12} spellCheck={false} />
            </details>
            <label>Depois do parágrafo{' '}
              <input name="apos" type="number" min={0} max={30} defaultValue={Number.isInteger(b.apos) ? b.apos : (parte ?? 2)} required />
            </label>
            <button className="adm-btn adm-approve">Adicionar na matéria</button>
          </form>
        </li>
      ))}
    </ol>
  );
}
