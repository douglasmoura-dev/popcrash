import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE, validSession } from '@/lib/admin-auth';
import { db } from '@/lib/db';
import { aggregate, type RunData } from '@/lib/llm-metrics';
import { AdminShell } from '../_ui/AdminShell';
import '../admin.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Backoffice · IA', robots: { index: false, follow: false } };

const PERIODOS = [7, 30, 90] as const;
const usd = (v: number) => `US$ ${v.toFixed(v < 0.01 ? 5 : 3)}`;

function Lista({ titulo, itens, vazio }: { titulo: string; itens: [string, number][]; vazio: string }) {
  return (
    <section className="adm-card">
      <h2>{titulo}</h2>
      {itens.length === 0 ? <p className="adm-empty">{vazio}</p> : (
        <table className="adm-table"><tbody>
          {itens.map(([k, n]) => <tr key={k}><td>{k}</td><td>{n}</td></tr>)}
        </tbody></table>
      )}
    </section>
  );
}

// Painel de custo e qualidade da IA (diretriz Free First). Lê só a tabela llm_runs; nenhuma IA aqui.
export default async function IaPage(props: { searchParams: Promise<{ d?: string }> }) {
  const searchParams = await props.searchParams;
  // O middleware já exige sessão em /admin/*; checagem repetida aqui por defesa em profundidade.
  if (!(await validSession((await cookies()).get(SESSION_COOKIE)?.value))) redirect('/admin/login');
  const dias = PERIODOS.find((p) => String(p) === searchParams.d) ?? 7;
  const [{ ok }] = await db`SELECT to_regclass('public.llm_runs') IS NOT NULL AS ok`;
  const rows: RunData[] = ok
    ? (await db.unsafe('SELECT data FROM llm_runs WHERE created_at > now() - make_interval(days => $1) ORDER BY id DESC LIMIT 5000', [dias]))
        .map((r) => (typeof r.data === 'string' ? JSON.parse(r.data) : r.data) as RunData) // o fill-news grava o JSON como texto dentro do jsonb
    : [];
  const m = aggregate(rows);
  const kpis: [string, string][] = [
    ['Matérias', String(m.materias)],
    ['Custo total', usd(m.custoTotal)],
    ['Custo por matéria', usd(m.custoMedio)],
    ['Tokens por matéria', m.tokensMedio.toLocaleString('pt-BR')],
    ['Tempo médio', `${m.tempoMedioS.toLocaleString('pt-BR')} s`],
    ['Falhas de modelo por matéria', m.falhasPorMateria.toLocaleString('pt-BR')],
    ['Matérias sem blocos', String(m.semBlocos)],
    ['Com fallback visual', String(m.comFallback)],
    ['Respostas do cache', String(m.cacheHits)],
  ];
  return (
    <AdminShell active="ia">
      <header className="adm-head">
        <h1>IA · custo e qualidade</h1>
      </header>
      <nav className="adm-tabs">
        {PERIODOS.map((p) => <Link key={p} href={`/admin/ia?d=${p}`} className={p === dias ? 'is-active' : ''}>{p} dias</Link>)}
      </nav>
      {!ok && <p className="adm-warn">Sem dados ainda: a tabela llm_runs é criada pelo popcrash-news na primeira matéria com LLM_TELEMETRY_DB=1.</p>}
      <section className="adm-kpis">
        {kpis.map(([k, v]) => <div key={k} className="adm-kpi"><span>{k}</span><strong>{v}</strong></div>)}
      </section>
      <div className="adm-ia-grid">
        <Lista titulo="Modelos usados" itens={m.modelos} vazio="Nenhum." />
        <Lista titulo="Nível (grátis, barato, premium)" itens={m.niveis} vazio="Nenhum." />
        <Lista titulo="Componentes selecionados" itens={m.componentes} vazio="Nenhum." />
        <Lista titulo="Componentes rejeitados" itens={m.rejeitados} vazio="Nenhum." />
        <Lista titulo="Matérias por nicho" itens={m.nichos.map(([k, v]) => [`${k} (${usd(v.usd)})`, v.n])} vazio="Nenhum." />
      </div>
    </AdminShell>
  );
}
