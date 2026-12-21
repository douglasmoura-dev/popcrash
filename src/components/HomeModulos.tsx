import Link from 'next/link';
import { renderBlock, RadioTabs } from '@/components/A2uiBlocks';
import { CalendarioInterativo, EnqueteInterativa } from '@/components/A2uiInteractive';
import { NicheTag } from '@/components/PostCard';
import { nicheByKey } from '@/components/niches';
import { safeUrl } from '@/lib/html';
import { pollKey } from '@/lib/poll-key';
import { tagPath } from '@/lib/tags';
import type { ModulosHome, PainelRadar } from '@/lib/home-radar';
import type { AbaAgenda } from '@/lib/lancamentos';

type Modulos = Omit<ModulosHome, 'agenda'> & { agenda: AbaAgenda[] };

// Home generativa (#268): módulos A2UI da home, todos SSR. Cada módulo some sem dado (ver lib/home-radar.ts).
// data-home-modulo marca cada módulo para medir engajamento por módulo (cliques/scroll) sem mudar o schema.

const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });

function Resumo({ itens, largo }: { itens: ModulosHome['resumo']; largo: boolean }) {
  return (
    <section className={largo ? 'a2ui-block home-resumo home-largo' : 'a2ui-block home-resumo'} data-home-modulo="resumo" aria-labelledby="home-resumo-t">
      <h2 className="a2ui-title" id="home-resumo-t">O dia em {itens.length} notícias</h2>
      <ol>
        {itens.map((i) => {
          const img = safeUrl(i.cover_url);
          return (
            <li key={i.href}>
              {img ? <img src={img} alt="" loading="lazy" decoding="async" width={96} height={54} /> : <span className="home-resumo-sem" aria-hidden="true" />}
              <div>
                <p className="home-resumo-meta"><NicheTag niche={i.niche} /> <time dateTime={i.created_at}>{hora(i.created_at)}</time></p>
                <Link href={i.href} className="home-resumo-tit">{i.titulo}</Link>
                <p>{i.resumo}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// Radar: Abas (rádio + CSS, sem JS) com Barras de matérias por assunto; links para a página de cada tema.
function Radar({ paineis, metodologia, largo }: { paineis: PainelRadar[]; metodologia: string; largo: boolean }) {
  return (
    <div className={largo ? 'home-radar home-largo' : 'home-radar'} data-home-modulo="radar">
      <RadioTabs
        nome="home-radar"
        titulo="Radar PopCrash: assuntos da semana"
        className=""
        paineis={paineis.map((p) => ({
          rotulo: p.niche ? nicheByKey(p.niche)?.label ?? p.niche : 'Tudo',
          node: (
            <>
              {renderBlock({ component: 'Barras', titulo: p.niche ? `Mais cobertos em ${nicheByKey(p.niche)?.label}` : 'Mais cobertos no PopCrash', unidade: 'matérias', itens: p.assuntos.map((a) => ({ rotulo: a.nome, valor: a.materias })) }, `b-${p.niche ?? 'tudo'}`)}
              <p className="home-radar-links">
                {p.assuntos.map((a) => (
                  <Link key={a.slug} href={tagPath(a.nome)} className="topic-chip">{a.nome}</Link>
                ))}
              </p>
            </>
          ),
        }))}
      />
      <p className="home-metodologia"><strong>Metodologia:</strong> {metodologia}</p>
    </div>
  );
}

// `parte`: 'radar' rende só o radar (vai no fim da home); 'principal' rende o resto.
export function HomeModulos({ m: todos, parte = 'principal' }: { m: Modulos; parte?: 'principal' | 'radar' }) {
  const m = parte === 'radar' ? { ...todos, resumo: [], agenda: [], enquete: null } : { ...todos, radar: [] };
  const temAgenda = (m.agenda[0]?.itens.length ?? 0) >= 2;
  if (!m.resumo.length && !m.radar.length && !temAgenda && !m.enquete) return null;
  return (
    <div className="home-modulos">
      {m.resumo.length > 0 && <Resumo itens={m.resumo} largo={!temAgenda} />}
      {temAgenda && (
        <div className="home-agenda" data-home-modulo="agenda">
          {m.agenda.length > 1 ? (
            <RadioTabs
              nome="home-agenda"
              titulo="Próximos lançamentos"
              className=""
              paineis={m.agenda.map((a) => ({ rotulo: a.rotulo, node: <CalendarioInterativo itens={a.itens} /> }))}
            />
          ) : (
            <CalendarioInterativo titulo="Próximos lançamentos" itens={m.agenda[0].itens} />
          )}
          <p className="home-metodologia">Datas das matérias do PopCrash, do TMDB (filmes nos cinemas do Brasil e séries no streaming), das lojas Steam e Nintendo (jogos) e do AniList (animes).</p>
        </div>
      )}
      {m.radar.length > 0 && <Radar paineis={m.radar} metodologia={m.metodologia} largo={!m.enquete} />}
      {m.enquete && (
        <div className="home-enquete" data-home-modulo="enquete">
          <EnqueteInterativa
            slug={(process.env.POLL_SALT ?? '').length >= 32 ? m.enquete.slug : undefined}
            poll={pollKey(m.enquete.pergunta)}
            pergunta={m.enquete.pergunta}
            opcoes={m.enquete.opcoes}
            formato={m.enquete.formato}
          />
          <p className="home-metodologia">Enquete da matéria <Link href={`/posts/${m.enquete.slug}`}>{m.enquete.materia}</Link>.</p>
        </div>
      )}
    </div>
  );
}
