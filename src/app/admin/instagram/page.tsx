import Link from 'next/link';
import { db } from '@/lib/db';
import { safeUrl } from '@/lib/html';
import { conta, limiteDoDia } from '@/lib/instagram';
import { AdminShell } from '../_ui/AdminShell';
import { colarTokenAction, conectarAction, desconectarAction, salvarAppAction } from './actions';
import { redirectUri } from './config';
import '../admin.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Instagram', robots: { index: false, follow: false } };

const ESTADO: Record<string, string> = { rascunho: 'Sai ao aprovar', publicando: 'Publicando…', publicado: 'No Instagram', erro: 'Falhou' };

async function fila() {
  try {
    return await db.unsafe(
      `SELECT i.post_id, i.estado, i.permalink, i.erro, i.publicado_em, p.title, p.status::text AS status
       FROM instagram_posts i JOIN posts p ON p.id = i.post_id
       WHERE i.ativo OR i.estado = 'publicado' ORDER BY i.atualizado_em DESC LIMIT 50`,
    );
  } catch {
    return [];
  }
}

export default async function InstagramPage(props: { searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const sp = await props.searchParams;
  const c = await conta();
  const limite = c.conectada ? await limiteDoDia() : null;
  const itens = c.tabelas ? await fila() : [];
  const dias = c.expira ? Math.max(0, Math.round((c.expira.getTime() - Date.now()) / 86_400_000)) : null;

  return (
    <AdminShell active="instagram">
      <header className="adm-head">
        <div>
          <h1>Instagram</h1>
          <p className="adm-hint">Conecte o @popcrashbr e escolha, em cada matéria (aba Instagram), as fotos e a legenda. A matéria marcada sai no Instagram quando você aprova.</p>
        </div>
      </header>
      {sp.ok && <p className="adm-ok" role="status">{sp.ok.slice(0, 200)}</p>}
      {sp.erro && <p className="adm-error" role="alert">{sp.erro.slice(0, 200)}</p>}

      {!c.tabelas ? (
        <p className="adm-warn">Falta criar as tabelas do Instagram no banco (<code>node scripts/posts-admin.mjs instagram-tabelas</code> no popcrash-news).</p>
      ) : (
        <>
          <section className="adm-ig-card">
            <h2>Conta</h2>
            {c.conectada ? (
              <div className="adm-ig-conta">
                <p><strong>Conectado como @{c.username}</strong>{dias != null && <> · acesso renova sozinho (vence em {dias} dias sem uso)</>}</p>
                {limite && <p className="adm-meta">Hoje: {limite.usados} de {limite.total} posts permitidos pelo Instagram.</p>}
                <div className="adm-actions" style={{ justifyContent: 'flex-start' }}>
                  <a className="adm-btn" href={`https://www.instagram.com/${c.username}/`} target="_blank" rel="noopener noreferrer">Abrir perfil ↗</a>
                  <form action={conectarAction}><button className="adm-btn">Reconectar</button></form>
                  <form action={desconectarAction}><button className="adm-btn adm-reject">Desconectar</button></form>
                </div>
              </div>
            ) : (
              <p className="adm-meta">{c.tokenIlegivel ? 'O acesso salvo não abre mais (a senha do admin mudou). Conecte de novo.' : 'Ainda não conectado.'}</p>
            )}
          </section>

          <section className="adm-ig-card">
            <h2>{c.conectada ? 'App da Meta' : 'Como conectar'}</h2>
            {!c.conectada && (
              <ol className="adm-ig-passos">
                <li>No app do Instagram, deixe o @popcrashbr como <strong>conta profissional</strong> (Criador ou Empresa).</li>
                <li>Em <a href="https://developers.facebook.com/apps/" target="_blank" rel="noopener noreferrer">developers.facebook.com/apps ↗</a>, crie um app do tipo Empresa e adicione o produto <strong>Instagram</strong> → <em>API com login do Instagram</em>.</li>
                <li>Em <em>Configurar login da empresa</em>, cole este endereço de redirecionamento:<br /><code className="adm-ig-code">{redirectUri()}</code></li>
                <li>Em <em>Funções do app → Testadores do Instagram</em>, adicione o @popcrashbr e aceite o convite no Instagram (Configurações → Apps e sites). Com isso o app funciona em modo de desenvolvimento, sem revisão da Meta.</li>
                <li>Copie o <strong>ID do app do Instagram</strong> e a <strong>chave secreta do app do Instagram</strong> para o formulário abaixo e clique em Conectar.</li>
              </ol>
            )}
            <form action={salvarAppAction} className="adm-ig-form">
              <label>ID do app do Instagram
                <input name="app_id" inputMode="numeric" defaultValue={c.appId ?? ''} required />
              </label>
              <label>Chave secreta do app do Instagram {c.temSegredo && <small>(já salva; deixe vazio para manter)</small>}
                <input name="app_secret" type="password" autoComplete="off" placeholder={c.temSegredo ? '••••••••' : ''} />
              </label>
              <button className="adm-btn">Salvar app</button>
            </form>
            {!c.conectada && c.appId && c.temSegredo && (
              <form action={conectarAction}><button className="adm-btn adm-approve adm-ig-conectar">Conectar com o Instagram</button></form>
            )}
            <details className="adm-ig-token">
              <summary>Prefiro colar um token gerado no painel da Meta</summary>
              <form action={colarTokenAction} className="adm-ig-form">
                <label>Token de acesso do Instagram
                  <input name="token" type="password" autoComplete="off" required />
                </label>
                <button className="adm-btn">Usar este token</button>
              </form>
            </details>
          </section>

          <section className="adm-ig-card">
            <h2>Matérias marcadas</h2>
            {!itens.length && <p className="adm-empty">Nenhuma ainda. Marque na lista de matérias ou na aba Instagram de cada uma.</p>}
            <ul className="adm-ig-fila">
              {itens.map((r) => (
                <li key={r.post_id}>
                  <Link href={`/admin/posts/${r.post_id}?aba=instagram`}>{r.title}</Link>
                  <span className={`adm-ig-estado is-${r.estado}`}>{ESTADO[String(r.estado)] ?? r.estado}</span>
                  {safeUrl(r.permalink) && <a href={safeUrl(r.permalink)!} target="_blank" rel="noopener noreferrer" className="adm-link">ver post ↗</a>}
                  {r.estado === 'erro' && r.erro && <small className="adm-error">{String(r.erro).slice(0, 160)}</small>}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </AdminShell>
  );
}
