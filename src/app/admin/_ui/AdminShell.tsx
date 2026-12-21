import Link from 'next/link';
import { SITE_URL } from '@/lib/seo';
import type { ReactNode } from 'react';
import { db } from '@/lib/db';
import { PUBLISHED, pendingStatus, postsSchema, rejectedStatus } from '@/lib/post-status';
import { logout } from '../actions';
import { PasskeyButton } from '../login/confirmar/PasskeyClient';

export type AdminSection = 'pendentes' | 'publicadas' | 'reprovadas' | 'todas' | 'ia' | 'instagram';

// Contagem por status para o menu (uma consulta só).
async function counts() {
  const schema = await postsSchema();
  const n = new Map<string, number>(
    (await db`SELECT status::text AS s, COUNT(*)::int AS n FROM posts GROUP BY 1`).map((r) => [String(r.s), Number(r.n)]),
  );
  const of = (s: string | null) => (s ? (n.get(s) ?? 0) : null);
  return { pendentes: of(pendingStatus(schema)), publicadas: of(PUBLISHED), reprovadas: of(rejectedStatus(schema)) };
}

// Moldura do backoffice: menu fixo à esquerda (filas + ferramentas) e conteúdo à direita.
export async function AdminShell({ active, children }: { active?: AdminSection; children: ReactNode }) {
  const c = await counts();
  const item = (key: AdminSection, label: string, n?: number | null) => (
    <Link href={key === 'ia' || key === 'instagram' ? `/admin/${key}` : `/admin?s=${key}`} className={`adm-nav-item${active === key ? ' is-active' : ''}`}>
      <span>{label}</span>
      {n != null && <b className={key === 'pendentes' && n > 0 ? 'is-hot' : ''}>{n}</b>}
    </Link>
  );
  return (
    <div className="adm-shell">
      <nav className="adm-nav" aria-label="Backoffice">
        <Link href="/admin" className="adm-brand">PopCrash<small>backoffice</small></Link>
        <p className="adm-nav-label">Matérias</p>
        {item('pendentes', 'Para revisar', c.pendentes)}
        {item('publicadas', 'Publicadas', c.publicadas)}
        {item('reprovadas', 'Reprovadas', c.reprovadas)}
        {item('todas', 'Todas')}
        <p className="adm-nav-label">Painéis</p>
        {item('ia', 'IA: custo e qualidade')}
        <p className="adm-nav-label">Redes</p>
        {item('instagram', 'Instagram')}
        <div className="adm-nav-foot">
          <a href={SITE_URL} target="_blank" rel="noopener noreferrer" className="adm-link">Abrir o site ↗</a>
          <PasskeyButton mode="register" label="Adicionar aparelho" next="/admin" />
          <form action={logout}><button className="adm-link">Sair</button></form>
        </div>
      </nav>
      <main className="adm adm-content">{children}</main>
    </div>
  );
}
