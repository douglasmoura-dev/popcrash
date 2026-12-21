import { isValidElement, type JSX, type ReactNode } from 'react';
import { splitContent, rotuloPainel, rotuloNoContainer, SPOILER_AVISO, ANGULOS } from '../../scripts/a2ui.mjs';
import { valorRanking } from '../lib/ranking-valor';
import { hrefSeguro } from '../lib/href-seguro';
import { ControleInterativo, AbasLigadas, TabelaInterativa, CronologiaInterativa, CalendarioInterativo, AoVivoInterativo, GlossarioInterativo, QuizInterativo, EnqueteInterativa, ContagemInterativa, MaratonaInterativa, RecomendacoesInterativa, GuiaInterativo, TierListInterativa, SimuladorInterativo, MapaInterativo, ObjetosInterativo, ChecklistInterativo, DecisaoInterativa, HabilidadesInterativa, DraftInterativo, ZoomFigura, SliderComparacao, PlayerVideo, TempoLink, EmbedSobDemanda, ArrastePanorama } from './A2uiInteractive';
import { GrafoSvg, rotuloRelacao } from './a2ui/grafo';
import { arvore } from '../../scripts/grafos.mjs';
import { pollKey } from '@/lib/poll-key';
import { textoVariacao, fmt as fmtNum } from '../../scripts/quant.mjs';
import { CONTAINERS, isNav, slotsDe, normLayout } from '../../scripts/a2ui-catalog.mjs';
import { socialEmbedUrl, socialLink } from '../../scripts/social.mjs';
import { estadoInicial, normEstado } from '../../scripts/a2ui-state.mjs';
import { EstadoProvider } from './A2uiEstado';
import { Codigo, Terminal, Formula, Telas, Gamut, Memoria, Tokens, Especificacoes } from './A2uiTecnico';
import { menosTempo } from '@/lib/duelo';
import { Avatar, Badge, Callout, EmptyState, Icon, ProgressBar, Rating, StatCard, type Tom } from './a2ui/ui';
import { Linhas, Radar, RadarSvg, MapaCalor, Treemap, Dispersao, Cascata, Histograma, Fluxos } from './a2ui/Graficos';
import { CustoDetalhado, Produto, Download } from './a2ui/Comercio';

// Renderer do catálogo A2UI do PopCrash (https://popcrash.com.br/a2ui/catalog/v1).
// Renderiza no servidor, com HTML semântico e só com o DS (classes .a2ui-*): bom para SEO.
// Tabela e Cronologia hidratam controles opcionais; sem JS o conteúdo é o mesmo.
// Cada bloco já chega validado por splitContent: só componentes do catálogo e texto puro.

type Block = Record<string, any>;

export { splitContent };

function FichaJogo({ b }: { b: Block }) {
  const rows: [string, string | undefined][] = [
    ['Plataformas', b.plataformas?.join(', ')],
    ['Lançamento', b.lancamento],
    ['Desenvolvedora', b.desenvolvedora],
    ['Publicadora', b.publicadora],
    ['Gênero', b.genero],
  ];
  return (
    <aside className="a2ui-block a2ui-ficha" aria-label={`Ficha de ${b.nome}`}>
      <p className="a2ui-kicker">Ficha do jogo</p>
      <h2 className="a2ui-title">{b.nome}</h2>
      <dl>
        {rows.filter(([, v]) => v).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}

const umTrailer = (v: Block) => (
  <>
    <PlayerVideo videoId={v.videoId} titulo={v.titulo} />
    <figcaption>{v.titulo} · <a href={`https://www.youtube.com/watch?v=${v.videoId}`} target="_blank" rel="noopener noreferrer">YouTube</a></figcaption>
    {(v.quem || v.data) && (
      <p className="a2ui-anuncio">{v.quem && <>Anúncio: <strong>{v.quem}</strong></>}{v.quem && v.data && ' · '}{v.data && <>Previsto para <strong>{v.data}</strong></>}</p>
    )}
  </>
);
// Trailer: com "outros" (14/12, trailers oficiais dos outros títulos da matéria), um bloco só com uma aba por título.
function Trailer({ b, slug }: { b: Block; slug?: string }) {
  if (!b.outros?.length) return <figure className="a2ui-block a2ui-trailer">{umTrailer(b)}</figure>;
  const todos: Block[] = [b, ...b.outros];
  const nome = `trailers-${hash(`${slug || ''}|${todos.map((v) => v.videoId).join('|')}`)}`;
  return (
    <RadioTabs nome={nome} titulo={b.outros.some((o: Block) => o.quem) ? 'Anúncios' : 'Trailers'} padrao="Trailers" className="a2ui-trailers" paineis={todos.map((v, i) => ({
      rotulo: v.rotulo || `Trailer ${i + 1}`,
      node: <figure className="a2ui-trailer">{umTrailer(v)}</figure>,
    }))} />
  );
}

// Comparacao (#140): o que é igual nos dois lados fica em "Em comum" (calculado), separado das diferenças. Sem JS.
function Comparacao({ b }: { b: Block }) {
  return (
    <section className="a2ui-block a2ui-comparacao">
      {b.titulo && <h2 className="a2ui-title">{b.titulo}</h2>}
      <div className="a2ui-cols">
        {[b.esquerda, b.direita].map((lado: Block, i: number) => (
          <div key={i}>
            <h3>{lado.rotulo}</h3>
            {lado.itens.length ? <ul>{lado.itens.map((t: string, j: number) => <li key={j}>{t}</li>)}</ul> : <EmptyState>Nada além do que é comum.</EmptyState>}
          </div>
        ))}
      </div>
      {b.comum?.length > 0 && (
        <details className="a2ui-comum">
          <summary>Em comum ({b.comum.length})</summary>
          <ul>{b.comum.map((t: string, j: number) => <li key={j}>{t}</li>)}</ul>
        </details>
      )}
    </section>
  );
}

// Destaques: resumo e, se houver, o impacto por público (#138): o que muda, para quem, e a limitação citada.
const DIMENSAO: Record<string, string> = { preco: 'Preço', data: 'Data', desempenho: 'Desempenho', acesso: 'Acesso', conteudo: 'Conteúdo' };
function Destaques({ b }: { b: Block }) {
  const itens = Array.isArray(b.itens) ? b.itens : [];
  const impactos = Array.isArray(b.impactos) ? b.impactos : [];
  return (
    <section className="a2ui-block a2ui-destaques">
      <h2 className="a2ui-title">{b.titulo}</h2>
      {itens.length > 0 && <ul>{itens.map((t: string, i: number) => <li key={i}>{t}</li>)}</ul>}
      {impactos.length > 0 && (
        <>
          {itens.length > 0 && <h3 className="a2ui-impacto-titulo">O que muda e para quem</h3>}
          <dl className="a2ui-impacto">
            {impactos.map((i: Block, k: number) => (
              <div key={k}>
                <dt><Badge variante="contorno" tom="alerta" className="a2ui-impacto-tag">{DIMENSAO[i.dimensao] || 'Conteúdo'}</Badge> {i.publico}</dt>
                <dd>{i.muda}{i.limitacao && <span className="a2ui-impacto-lim"><strong>Limitação:</strong> {i.limitacao}</span>}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}

function Numeros({ b }: { b: Block }) {
  return (
    <section className="a2ui-block a2ui-numeros" aria-label="Números">
      {b.itens.map((n: Block, i: number) => (
        <StatCard key={i} valor={n.valor} rotulo={n.rotulo} grafico={Array.isArray(n.serie) && n.serie.length >= 3 ? <Sparkline valores={n.serie} /> : undefined} />
      ))}
    </section>
  );
}

// Ranking (#78): lista ordenada na ordem da fonte (posição = ordem do <ol>).
// Ranking (UI First, 14/12): com valores numéricos, cada linha ganha uma barra do tamanho do valor (gráfico sem JS);
// a unidade (cópias, US$) aparece embaixo do título para o número nunca ficar ambíguo.
function Ranking({ b }: { b: Block }) {
  const nums = b.itens.map((r: Block) => valorRanking(r.valor));
  const max = nums.every((n: number | null) => n !== null) ? Math.max(...(nums as number[])) : 0;
  return (
    <section className="a2ui-block a2ui-ranking">
      {b.titulo && <h2 className="a2ui-title">{b.titulo}</h2>}
      {b.unidade && <p className="a2ui-ranking-unidade">Em {b.unidade}</p>}
      <ol className={max > 0 ? 'a2ui-ranking-barras' : undefined}>
        {b.itens.map((r: Block, i: number) => (
          <li key={i} className={b.destaque && r.nome === b.destaque ? 'a2ui-ranking-destaque' : undefined}>
            <span className="a2ui-ranking-pos" {...(b.foraDoTop && i === b.itens.length - 1 ? { 'aria-label': 'fora do top' } : {})}>{b.foraDoTop && i === b.itens.length - 1 ? '–' : i + 1}</span><span>{r.nome}</span>{r.valor && <strong>{r.valor}</strong>}
            {max > 0 && <span className="a2ui-ranking-barra" aria-hidden="true"><span style={{ width: `${Math.max(2, Math.round(((nums[i] as number) / max) * 100))}%` }} /></span>}
          </li>
        ))}
      </ol>
    </section>
  );
}

// Notas (#78): sempre atribuídas ao veículo citado na fonte; o PopCrash não dá nota própria.
// Notas (#143): nota como a fonte escreve, com barra na escala dela; agregador e veículo rotulados em texto.
// Dimensões de um avaliador citado em barras e, com 3+, radar SVG decorativo. Média só com pesos da fonte.
// Radar das dimensões: o mesmo SVG do bloco Radar (#198), pequeno e sem rótulos (os valores estão na lista ao lado).
const RadarNotas = ({ dims }: { dims: Block[] }) => <RadarSvg eixos={dims.map((d) => d.nome)} series={[dims.map((d) => d.pct ?? 0)]} max={100} rotulos={false} className="a2ui-radar" />;
function Notas({ b }: { b: Block }) {
  const itens: Block[] = Array.isArray(b.itens) ? b.itens : [];
  const dims: Block[] = Array.isArray(b.dimensoes) ? b.dimensoes : [];
  return (
    <section className="a2ui-block a2ui-notas" aria-label={b.titulo || 'Notas da crítica'}>
      {b.titulo && <h2 className="a2ui-title">{b.titulo}</h2>}
      {itens.length > 0 && (
        <dl>
          {itens.map((n, i) => (
            <div key={i}>
              <dt>{n.veiculo}{n.tipo && <Badge variante="contorno" className="a2ui-extremo">{n.tipo === 'agregador' ? 'agregador' : 'veículo'}</Badge>}</dt>
              <dd><Rating nota={n.nota} escala={n.escala} pct={n.pct} /></dd>
            </div>
          ))}
        </dl>
      )}
      {dims.length > 0 && (
        <div className="a2ui-notas-dims">
          <h3>Por critério, segundo {b.avaliador}</h3>
          {dims.length >= 3 && <RadarNotas dims={dims} />}
          <dl>
            {dims.map((d, i) => (
              <div key={i}><dt>{d.nome}{d.peso ? <Badge variante="contorno" className="a2ui-extremo">peso {d.peso}%</Badge> : null}</dt><dd><Rating nota={d.nota} pct={d.pct} /></dd></div>
            ))}
          </dl>
          {typeof b.media === 'number' && <Callout tom="destaque" className="a2ui-historico-menor">Média ponderada com os pesos citados: <strong>{String(b.media).replace('.', ',')} de 100</strong> (calculada pelo PopCrash)</Callout>}
        </div>
      )}
      <Callout>Notas atribuídas a quem deu, como a notícia cita. Agregador reúne várias críticas; o PopCrash não dá nota.</Callout>
    </section>
  );
}

// Rumores (#85): status com rótulo em texto (não só cor), fonte e data quando a notícia cita. Sem JS.
const RUMOR_LABEL: Record<string, string> = { confirmado: 'Confirmado', rumor: 'Rumor', especulacao: 'Especulação', desmentido: 'Desmentido' };
const RUMOR_TOM: Record<string, Tom> = { confirmado: 'sucesso', rumor: 'alerta', especulacao: 'neutro', desmentido: 'perigo' };
function Rumores({ b }: { b: Block }) {
  return (
    <section className="a2ui-block a2ui-rumores" aria-label={b.titulo}>
      <h2 className="a2ui-title">{b.titulo}</h2>
      <ul>
        {(Array.isArray(b.itens) ? b.itens : [])
          // Defesa extra: só status do enum e texto string (o validador já garante; React escapa o texto).
          .filter((r: Block) => Object.hasOwn(RUMOR_LABEL, r?.status) && typeof r.afirmacao === 'string')
          .map((r: Block, i: number) => (
            <li key={i} className={`a2ui-rumor a2ui-rumor-${r.status}`}>
              <Badge tom={RUMOR_TOM[r.status]} className="a2ui-rumor-status">{RUMOR_LABEL[r.status]}</Badge>
              <span className="a2ui-rumor-texto">{r.afirmacao}</span>
              {(r.fonte || r.data) && <small>{[r.fonte && `Fonte: ${r.fonte}`, r.data].filter((x) => typeof x === 'string' && x).join(' · ')}</small>}
            </li>
          ))}
      </ul>
      <Callout>Status segundo as fontes citadas na notícia, na data da publicação. Teorias de fãs aparecem como especulação.</Callout>
    </section>
  );
}

// Requisitos (#86): tabela com um nível por coluna; só o que a fonte oficial publicou. Sem JS.
const REQ_ROWS: [string, string][] = [['so', 'Sistema'], ['cpu', 'Processador'], ['gpu', 'Placa de vídeo'], ['ram', 'Memória RAM'], ['vram', 'VRAM'], ['armazenamento', 'Armazenamento'], ['resolucao', 'Resolução'], ['fps', 'FPS']];
function Requisitos({ b }: { b: Block }) {
  const rows = REQ_ROWS.filter(([k]) => b.niveis.some((l: Block) => l[k]));
  return (
    <section className="a2ui-block a2ui-requisitos" aria-label={b.titulo}>
      <h2 className="a2ui-title">{b.titulo}{b.jogo ? ` · ${b.jogo}` : ''}</h2>
      <div className="a2ui-scroll">
        <table>
          <thead><tr><td />{b.niveis.map((l: Block, i: number) => <th key={i} scope="col">{l.nome}</th>)}</tr></thead>
          <tbody>
            {rows.map(([k, label]) => (
              <tr key={k}><th scope="row">{label}</th>{b.niveis.map((l: Block, i: number) => <td key={i}>{l[k] || '—'}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      <Callout>Requisitos como divulgados na notícia. Desempenho real depende da configuração; FPS só quando a fonte informa.</Callout>
    </section>
  );
}

// Recomendações (#89): ilha interativa; sem JS mostra a lista inteira com links para a busca interna.
function Recomendacoes({ b }: { b: Block }) {
  return <RecomendacoesInterativa titulo={b.titulo} base={b.base} itens={b.itens} />;
}

// Episodios (#88): lista de episódios e onde assistir; resumo com spoiler fica fechado (opt-in) e funciona sem JS.
function Episodios({ b }: { b: Block }) {
  const onde = Array.isArray(b.onde) ? b.onde : [];
  const itens = Array.isArray(b.itens) ? b.itens : [];
  return (
    <section className="a2ui-block a2ui-episodios" aria-label={b.titulo}>
      <h2 className="a2ui-title">{b.titulo}{b.serie ? ` · ${b.serie}` : ''}</h2>
      {onde.length > 0 && (
        <p className="a2ui-ep-onde"><strong>Onde assistir:</strong> {onde.map((o: Block) => [o.servico, o.regiao && `(${o.regiao})`, o.data && `desde ${o.data}`].filter(Boolean).join(' ')).join(' · ')}</p>
      )}
      {itens.length > 0 && (
        <ol>
          {itens.map((e: Block, i: number) => (
            <li key={i}>
              <div className="a2ui-ep-head">
                {e.numero && <span className="a2ui-ep-num">{e.numero}</span>}
                <strong>{e.titulo}</strong>
                {e.data && <time>{e.data}</time>}
              </div>
              {e.resumo && (e.spoiler
                ? <SpoilerReveal aviso="Mostrar resumo (spoiler)"><p>{e.resumo}</p></SpoilerReveal>
                : <p>{e.resumo}</p>)}
            </li>
          ))}
        </ol>
      )}
      <Callout>Datas e disponibilidade como informadas na notícia; podem mudar por região.</Callout>
    </section>
  );
}

// Premiacao (#91): categorias com indicados; vencedor marcado em texto ("Vencedor") e não só por cor. Douglas, 15/12:
// em slide, um card por vez com setas (rádios + CSS, sem JS, como a Galeria); sem CSS ou na impressão, todos.
const MAX_SLIDES_PREMIOS = 12;
function Premiacao({ b }: { b: Block }) {
  const categorias: Block[] = (Array.isArray(b.categorias) ? b.categorias : []).slice(0, MAX_SLIDES_PREMIOS);
  const n = categorias.length;
  const nome = `premios-${hash(`${b.titulo || ''}|${categorias.map((k) => k.categoria).join('|')}`)}`;
  const id = (i: number) => `${nome}-${(i + n) % n}`;
  const card = (k: Block) => {
    const indicados: string[] = Array.isArray(k.indicados) ? k.indicados : [];
    // Vencedor que está na lista: fica na 1ª linha dela, na cor de vencedor (Douglas, 21/12).
    const naLista = !!k.vencedor && indicados.length > 1 && indicados.includes(k.vencedor);
    return (
      <>
        <h3>{k.categoria}</h3>
        {k.vencedor && !naLista && (b.destaque
          ? <p className={`a2ui-vencedor ${k.vencedor === b.destaque ? 'a2ui-trofeu-ganho' : 'a2ui-trofeu-perdido'}`}><span className="a2ui-trofeu" aria-hidden="true">🏆</span> {k.vencedor === b.destaque ? <>{k.vencedor}</> : <>Ficou com {k.vencedor}</>}</p>
          : <p className="a2ui-vencedor"><Badge tom="destaque">Vencedor</Badge> {k.vencedor}</p>)}
        {indicados.length > 0 && (
          <ul>
            {naLista && <li className="a2ui-indicado-vencedor">{k.vencedor}<span className="sr-only"> (vencedor)</span></li>}
            {indicados.filter((x) => x !== k.vencedor).map((x) => <li key={x}>{x}</li>)}
          </ul>
        )}
      </>
    );
  };
  return (
    <section className={`a2ui-block a2ui-premiacao${n > 1 ? ' a2ui-premios-slide' : ''}`} aria-label={b.titulo} aria-roledescription={n > 1 ? 'carrossel' : undefined}>
      <h2 className="a2ui-title">{b.titulo}</h2>
      {(b.evento || b.data) && <Callout>{[b.evento, b.data].filter(Boolean).join(' · ')}</Callout>}
      {b.destaque && (() => {
        const ganhou = categorias.filter((k: Block) => k.vencedor === b.destaque).length;
        // Com o total da fonte ("oito estatuetas"), o placar deixa claro que a lista não tem todas.
        return <p className="a2ui-premiacao-placar"><strong>{b.destaque}</strong>: {b.total > ganhou ? `${b.total} vitórias, ${ganhou} delas listadas aqui` : b.total === ganhou && ganhou > 0 ? `${ganhou} vitórias, todas listadas aqui` : `${ganhou} de ${categorias.length} categorias citadas`}</p>;
      })()}
      {n > 1 && categorias.map((k, i) => (
        <input key={i} type="radio" className="a2ui-premios-radio" name={nome} id={id(i)} defaultChecked={i === 0} aria-label={`Categoria ${i + 1} de ${n}: ${k.categoria}`} />
      ))}
      <div className={n > 1 ? 'a2ui-premios-palco' : 'a2ui-premiacao-grid'}>
        {categorias.map((k: Block, i: number) => (
          <div key={i} className="a2ui-premiacao-cat" {...(n > 1 ? { 'aria-roledescription': 'slide', 'aria-label': `${i + 1} de ${n}` } : {})}>
            {card(k)}
            {n > 1 && (
              <div className="a2ui-premios-nav">
                <label className="a2ui-gal-seta a2ui-premios-seta" htmlFor={id(i - 1)} aria-label="Categoria anterior"><span aria-hidden="true">‹</span></label>
                <span className="a2ui-premios-contador" aria-hidden="true">{i + 1} / {n}</span>
                <label className="a2ui-gal-seta a2ui-premios-seta" htmlFor={id(i + 1)} aria-label="Próxima categoria"><span aria-hidden="true">›</span></label>
              </div>
            )}
          </div>
        ))}
      </div>
      {b.referencia?.url && <p className="a2ui-nota-fonte">Categorias completadas com <a href={hrefSeguro(b.referencia.url)} rel="nofollow noopener" target="_blank">{b.referencia.fonte}</a></p>}
    </section>
  );
}

// HistoricoPrecos (#92): tabela com data, loja e preço; menor preço destacado com texto. Sem JS.
function HistoricoPrecos({ b }: { b: Block }) {
  const pontos = Array.isArray(b.pontos) ? b.pontos : [];
  return (
    <section className="a2ui-block a2ui-historico" aria-label={b.titulo}>
      <h2 className="a2ui-title">{b.titulo}{b.produto ? ` · ${b.produto}` : ''}</h2>
      {b.menor && <Callout tom="destaque" className="a2ui-historico-menor">Menor preço citado: <strong>{b.menor}</strong></Callout>}
      {b.variacao && b.variacao.sentido !== 'estavel' && (
        <Callout tom="destaque" className="a2ui-historico-menor">Do primeiro ao último preço citado: <strong>{b.variacao.sentido === 'queda' ? 'queda' : 'alta'} de {textoVariacao(b.variacao).replace(/^[+-]/, '')}</strong></Callout>
      )}
      <table>
        <thead><tr><th scope="col">Data</th><th scope="col">Loja</th><th scope="col">Preço</th></tr></thead>
        <tbody>
          {pontos.map((p: Block, i: number) => (
            <tr key={i} className={p.valor === b.menor ? 'a2ui-historico-min' : undefined}><th scope="row">{p.data}</th><td>{p.loja || '—'}</td><td>{p.valor}</td></tr>
          ))}
        </tbody>
      </table>
      <Callout>Preços publicados na notícia, cada um na sua data. Não são ofertas ativas; confira na loja antes de comprar.</Callout>
    </section>
  );
}

// Guia (#87): ilha interativa (progresso local); sem JS a lista inteira e spoilers fechados em <details>.
function Guia({ b }: { b: Block }) {
  return <GuiaInterativo titulo={b.titulo} jogo={b.jogo} versao={b.versao} plataforma={b.plataforma} passos={Array.isArray(b.passos) ? b.passos : []} />;
}

// Patches (#87): versões com data e mudanças. Sem JS.
function Patches({ b }: { b: Block }) {
  const itens = Array.isArray(b.itens) ? b.itens : [];
  return (
    <section className="a2ui-block a2ui-patches" aria-label={b.titulo}>
      <h2 className="a2ui-title">{b.titulo}</h2>
      <ol>
        {itens.map((p: Block, i: number) => (
          <li key={i}>
            <div className="a2ui-ep-head"><strong>{p.versao}</strong>{p.data && <time>{p.data}</time>}</div>
            {p.mudancas?.length > 0 && <ul>{p.mudancas.map((m: string, k: number) => <li key={k}>{m}</li>)}</ul>}
          </li>
        ))}
      </ol>
    </section>
  );
}

// TierList (#90): ilha interativa; sem JS mostra os itens.
function TierList({ b }: { b: Block }) {
  return <TierListInterativa titulo={b.titulo} itens={Array.isArray(b.itens) ? b.itens : []} />;
}

// Objetos (#83): cartões com tipo, dono e onde aparece; ilha (#205) com busca, filtro e coleção. Sem JS, os cartões.
function Objetos({ b }: { b: Block }) {
  return <ObjetosInterativo titulo={b.titulo} universo={b.universo} colecao={b.colecao === true} itens={Array.isArray(b.itens) ? b.itens : []} />;
}

// Checklist e Decisao (#205): ilhas interativas; sem JS, a lista inteira e as respostas com os caminhos.
function Checklist({ b }: { b: Block }) {
  return <ChecklistInterativo titulo={b.titulo} contexto={b.contexto} itens={Array.isArray(b.itens) ? b.itens : []} />;
}
function Decisao({ b }: { b: Block }) {
  return <DecisaoInterativa titulo={b.titulo} perguntas={Array.isArray(b.perguntas) ? b.perguntas : []} resultados={Array.isArray(b.resultados) ? b.resultados : []} />;
}

// Cenas (#84): minutagem + descrição; o rótulo diz se é detalhe ou leitura (easter egg, referência, teoria). Sem JS.
const CENA_LABEL: Record<string, string> = { detalhe: 'Detalhe', 'easter-egg': 'Easter egg', referencia: 'Referência', teoria: 'Teoria' };
const CENA_TOM: Record<string, Tom> = { detalhe: 'sucesso', 'easter-egg': 'neutro', referencia: 'neutro', teoria: 'neutro' };
function Cenas({ b }: { b: Block }) {
  const itens = Array.isArray(b.itens) ? b.itens : [];
  return (
    <section className="a2ui-block a2ui-cenas" aria-label={b.titulo}>
      <h2 className="a2ui-title">{b.titulo}{b.obra ? ` · ${b.obra}` : ''}</h2>
      <ol>
        {itens.map((c: Block, i: number) => (
          <li key={i}>
            {b.videoId ? <TempoLink videoId={b.videoId} tempo={c.tempo} /> : <time className="a2ui-cena-tempo">{c.tempo}</time>}
            <Badge tom={CENA_TOM[c.tipo] ?? 'sucesso'} variante={c.tipo === 'teoria' ? 'contorno' : 'solido'} className={`a2ui-cena-tipo a2ui-cena-${CENA_LABEL[c.tipo] ? c.tipo : 'detalhe'}`}>{CENA_LABEL[c.tipo] ?? 'Detalhe'}</Badge>
            <span>{c.descricao}</span>
          </li>
        ))}
      </ol>
      <Callout>Minutagens citadas na notícia. Easter eggs, referências e teorias são leituras, não confirmação oficial.</Callout>
    </section>
  );
}

// Preços (#78): valor e moeda como a fonte publicou.
function Precos({ b }: { b: Block }) {
  return (
    <section className="a2ui-block a2ui-precos">
      <h2 className="a2ui-title">{b.titulo}</h2>
      <table>
        <tbody>
          {b.itens.map((p: Block, i: number) => (
            <tr key={i}><th scope="row">{p.rotulo}</th><td>{p.valor}</td></tr>
          ))}
        </tbody>
      </table>
      <Callout>Preços informados pela fonte na data da notícia; podem mudar.</Callout>
    </section>
  );
}

// Citação: fala real, copiada da fonte, com crédito.
// #206 (CitationPopover): quem disse, cargo, ocasião e data num popover sem JS (<details>), conferidos na fonte.
function Citacao({ b }: { b: Block }) {
  const contexto = b.contexto || b.data;
  return (
    <figure className="a2ui-block a2ui-citacao">
      <blockquote><p>{b.texto}</p></blockquote>
      <figcaption>
        {b.autor}{b.cargo ? `, ${b.cargo}` : ''}
        {b.original && (
          <details className="a2ui-popover">
            <summary aria-label={`Fala original de ${b.autor}`}>Original</summary>
            <p lang="en">{b.original}</p>
          </details>
        )}
        {contexto && (
          <details className="a2ui-popover">
            <summary aria-label={`Contexto da fala de ${b.autor}`}>Quando e onde</summary>
            <dl>
              {b.contexto && <><dt>Ocasião</dt><dd>{b.contexto}</dd></>}
              {b.data && <><dt>Data</dt><dd>{b.iso ? <time dateTime={b.iso}>{b.data}</time> : b.data}</dd></>}
            </dl>
          </details>
        )}
      </figcaption>
    </figure>
  );
}

// Comparação de tempo (Douglas, 15/12, referência do "fenômeno GTA"): capa de cada item, número grande, barra
// proporcional e o destaque calculado ("97,6% menos tempo que GTA 5"). Conta só com os números do bloco.
const TEMPO_UNID = new Set(['dias', 'semanas', 'meses', 'anos', 'horas']);
const UNID_1: Record<string, string> = { dias: 'dia', semanas: 'semana', meses: 'mês', anos: 'ano', horas: 'hora' };
function DueloTempo({ b }: { b: Block }) {
  const max = Math.max(...b.itens.map((i: Block) => i.valor));
  const min = Math.min(...b.itens.map((i: Block) => i.valor));
  const unid = (v: number) => (v === 1 ? UNID_1[b.unidade] || b.unidade : b.unidade);
  const d = menosTempo(b.itens);
  return (
    <figure className="a2ui-block a2ui-duelo">
      {b.titulo && <figcaption className="a2ui-title">{b.titulo}</figcaption>}
      <ul>
        {b.itens.map((i: Block, k: number) => (
          <li key={k} className={i.valor === min ? 'a2ui-duelo-vence' : undefined}>
            {i.imagem
              ? <Avatar className="a2ui-duelo-capa" src={i.imagem.url} alt={i.rotulo} credito={i.imagem.credito} pagina={i.imagem.pagina} width={84} height={112} />
              : <span className="a2ui-duelo-capa a2ui-elenco-iniciais" aria-hidden="true">{i.rotulo.length <= 6 ? i.rotulo : iniciais(i.rotulo)}</span>}
            <div>
              <span className="a2ui-duelo-nome">{i.rotulo}</span>
              <strong>{i.valor.toLocaleString('pt-BR')} {unid(i.valor)}{i.estimado && <small className="a2ui-estimado"> estimativa</small>}</strong>
              <ProgressBar pct={max ? (i.valor / max) * 100 : 0} minimo={2} secundaria={i.valor !== min} />
            </div>
          </li>
        ))}
      </ul>
      {d && (
        <p className="a2ui-duelo-destaque">
          <strong>{d.pct}% menos tempo</strong> <span>{d.mais} contra {d.que} ({d.a.toLocaleString('pt-BR')} contra {d.b.toLocaleString('pt-BR')} {b.unidade}). Conta feita com os números da matéria{b.itens.some((i: Block) => i.estimado) ? '; valores marcados são estimativas' : ''}.</span>
        </p>
      )}
      <Fonte b={b} />
    </figure>
  );
}

// Barras horizontais: largura proporcional ao maior valor (só CSS, sem JS).
function Barras({ b }: { b: Block }) {
  if (TEMPO_UNID.has(b.unidade) && b.itens.length >= 2 && b.itens.length <= 4) return <DueloTempo b={b} />;
  const max = Math.max(...b.itens.map((i: Block) => i.valor));
  const fmt = (v: number) => `${v.toLocaleString('pt-BR')}${b.unidade ? ` ${b.unidade}` : ''}`;
  return (
    <figure className={b.itens.some((i: Block) => i.texto) ? 'a2ui-block a2ui-barras a2ui-barras-texto' : 'a2ui-block a2ui-barras'}>
      {b.titulo && <figcaption className="a2ui-title">{b.titulo}</figcaption>}
      <ul>
        {b.itens.map((i: Block, k: number) => (
          <li key={k}>
            <span className="a2ui-bar-label">{i.rotulo}</span>
            <ProgressBar pct={max ? (i.valor / max) * 100 : 0} minimo={max ? 2 : 0} />
            <strong>{i.texto || fmt(i.valor)}</strong>
          </li>
        ))}
      </ul>
      <Fonte b={b} />
      {b.itens.some((i: Block) => i.referencia) && (
        <Callout>
          {b.itens.filter((i: Block) => i.referencia).map((i: Block, k: number) => (
            <span key={k}>{k ? ' · ' : ''}{i.rotulo}: <a href={hrefSeguro(i.referencia.url)} rel="nofollow noopener" target="_blank">{i.referencia.fonte}</a></span>
          ))}
          {b.itens.some((i: Block) => !i.referencia) && <span>{' · '}{b.itens.filter((i: Block) => !i.referencia).map((i: Block) => i.rotulo).join(', ')}: números da matéria</span>}
        </Callout>
      )}
    </figure>
  );
}

// Valor com unidade: moeda antes ("US$ 80 milhões"), % colado ("12%"), resto depois ("120 fps").
const MOEDA = /^(R\$|US\$|\$|€|£)\s*/;
function comUnidade(v: number, unidade = '') {
  const m = unidade.match(MOEDA);
  const resto = m ? unidade.slice(m[0].length) : unidade;
  const n = fmtNum(v);
  const corpo = resto === '%' ? `${n}%` : resto ? `${n} ${resto}` : n;
  return m ? `${m[1]} ${corpo}` : corpo;
}

// Variacao (#137): antes e depois em barras, com a variação calculada pelo código. A direção aparece em texto
// (alta/queda) e símbolo, nunca só por cor, e sem dizer se é bom ou ruim. Sem JS.
function Variacao({ b }: { b: Block }) {
  const itens = Array.isArray(b.itens) ? b.itens : [];
  return (
    <figure className="a2ui-block a2ui-variacao">
      {b.titulo && <figcaption className="a2ui-title">{b.titulo}</figcaption>}
      <div className="a2ui-variacao-grid">
        {itens.filter((i: Block) => i.calculo).map((i: Block, k: number) => {
          const max = Math.max(i.antes, i.depois) || 1;
          const s = i.calculo?.sentido;
          return (
            <div key={k} className="a2ui-variacao-item">
              <h3>{i.metrica}</h3>
              <dl>
                {([[b.antes, i.antes], [b.depois, i.depois]] as [string, number][]).map(([r, v], j) => (
                  <div key={j} className="a2ui-variacao-row">
                    <dt>{r}</dt>
                    <dd>
                      <ProgressBar pct={(v / max) * 100} secundaria={!j} />
                      <strong>{comUnidade(v, i.unidade)}</strong>
                    </dd>
                  </div>
                ))}
              </dl>
              <p className={`a2ui-delta a2ui-delta-${s}`}>
                <Icon nome={s === 'alta' || s === 'queda' ? s : 'estavel'} />{' '}
                {s === 'alta' ? 'Alta: ' : s === 'queda' ? 'Queda: ' : ''}{textoVariacao(i.calculo, i.unidade)}
              </p>
            </div>
          );
        })}
      </div>
      <Callout>Valores citados na notícia; variação calculada pelo PopCrash.{b.periodo ? ` ${b.periodo}.` : ''}{b.fonte ? ` Fonte: ${b.fonte}.` : ''}</Callout>
    </figure>
  );
}

// Mesmas cores das classes .a2ui-pilha-N (tokens do DS), na mesma ordem.
const PALETA = ['var(--orange)', 'var(--amber)', 'var(--white)', 'var(--muted)', 'var(--chart-5)', 'var(--chart-6)'];
const MAX_FATIAS_ROSCA = 5;

// Medidor (15/12): nota de agregador num arco (0 a escala), número em texto, e a variação desde a estreia.
const fmtNota = (n: number) => n.toLocaleString('pt-BR');
function Medidor({ b }: { b: Block }) {
  const itens: Block[] = Array.isArray(b.itens) ? b.itens : [];
  return (
    <figure className="a2ui-block a2ui-medidor">
      {b.titulo && <figcaption className="a2ui-title">{b.titulo}</figcaption>}
      <div className="a2ui-medidor-grid">
        {itens.map((i, k) => {
          const dif = typeof i.estreia === 'number' ? Math.round((i.nota - i.estreia) * 10) / 10 : null;
          return (
            <div key={k} className="a2ui-medidor-item">
              <svg className="a2ui-medidor-arco" viewBox="0 0 120 68" aria-hidden="true" focusable="false">
                <path className="a2ui-medidor-trilho" d="M10 60 A50 50 0 0 1 110 60" pathLength={100} />
                <path className="a2ui-medidor-valor" d="M10 60 A50 50 0 0 1 110 60" pathLength={100} strokeDasharray={`${Math.max(1, i.pct)} 100`} />
              </svg>
              <p className="a2ui-medidor-nota"><strong>{fmtNota(i.nota)}</strong> de {fmtNota(i.escala)}</p>
              <p className="a2ui-medidor-fonte">{i.fonte}</p>
              {dif !== null && (
                <p className={`a2ui-delta a2ui-delta-${dif > 0 ? 'alta' : 'queda'}`}>
                  <Icon nome={dif > 0 ? 'alta' : 'queda'} /> Estreou com {fmtNota(i.estreia)} ({dif > 0 ? '+' : '−'}{fmtNota(Math.abs(dif))})
                </p>
              )}
            </div>
          );
        })}
      </div>
      <Callout>Nota como a notícia cita, de quem deu. O PopCrash não dá nota.</Callout>
    </figure>
  );
}

// Barras empilhadas (15/12): cada item dividido nas mesmas partes; largura pelo maior total; valores em texto na lista.
function BarrasEmpilhadas({ b }: { b: Block }) {
  const itens: Block[] = Array.isArray(b.itens) ? b.itens : [];
  const partes: string[] = Array.isArray(b.partes) ? b.partes : [];
  const max = Math.max(...itens.map((i) => i.total)) || 1;
  const fmt = (v: number) => `${fmtNum(v)}${b.unidade ? ` ${b.unidade}` : ''}`;
  return (
    <figure className="a2ui-block a2ui-empilhadas">
      {b.titulo && <figcaption className="a2ui-title">{b.titulo}</figcaption>}
      <ul className="a2ui-pilha-lista a2ui-empilhadas-legenda">
        {partes.map((p, k) => <li key={k}><span className={`a2ui-pilha-cor a2ui-pilha-${k % 6}`} aria-hidden="true" />{p}</li>)}
      </ul>
      <ol className="a2ui-empilhadas-itens">
        {itens.map((i, k) => (
          <li key={k}>
            <p className="a2ui-empilhadas-rotulo"><span>{i.rotulo}</span><strong>{fmt(i.total)}</strong></p>
            <div className="a2ui-pilha" aria-hidden="true" style={{ width: `${Math.max(4, (i.total / max) * 100)}%` }}>
              {i.valores.map((v: number, j: number) => <span key={j} className={`a2ui-pilha-${j % 6}`} style={{ width: `${i.total ? (v / i.total) * 100 : 0}%` }} />)}
            </div>
            <p className="a2ui-empilhadas-valores">{partes.map((p, j) => `${p}: ${fmt(i.valores[j])}`).join(' · ')}</p>
          </li>
        ))}
      </ol>
      <Callout>Valores citados na notícia; total de cada item somado pelo PopCrash.{b.periodo ? ` ${b.periodo}.` : ''}{b.fonte ? ` Fonte: ${b.fonte}.` : ''}</Callout>
    </figure>
  );
}

// Proporcao (#137): 1 percentual vira anel; 2+ viram barra empilhada com a lista. O valor sempre em texto. Sem JS.
function Proporcao({ b }: { b: Block }) {
  const itens = Array.isArray(b.itens) ? b.itens : [];
  if (itens.length === 1) {
    const [i] = itens;
    return (
      <figure className="a2ui-block a2ui-proporcao">
        {b.titulo && <figcaption className="a2ui-title">{b.titulo}</figcaption>}
        <div className="a2ui-anel-wrap">
          <span className="a2ui-anel" aria-hidden="true" style={{ background: `conic-gradient(var(--orange) ${i.valor * 3.6}deg, var(--line) 0)` }}><span /></span>
          <p><strong>{fmtNum(i.valor)}%</strong> {i.rotulo}{b.base ? ` (${b.base})` : ''}</p>
        </div>
        <Fonte b={b} />
      </figure>
    );
  }
  // 2 a 5 partes: rosca (as fatias se leem bem); 6+: barra empilhada (fatias finas demais num círculo).
  if (itens.length <= MAX_FATIAS_ROSCA) {
    let acc = 0;
    const fatias = itens.map((i: Block, k: number) => {
      const de = acc;
      acc += i.valor;
      return `${i.calculado ? 'var(--line)' : PALETA[k % PALETA.length]} ${(de * 3.6).toFixed(1)}deg ${(acc * 3.6).toFixed(1)}deg`;
    });
    return (
      <figure className="a2ui-block a2ui-proporcao">
        {b.titulo && <figcaption className="a2ui-title">{b.titulo}</figcaption>}
        <div className="a2ui-anel-wrap a2ui-rosca">
          <span className="a2ui-anel" aria-hidden="true" style={{ background: `conic-gradient(${fatias.join(', ')})` }}><span /></span>
          <ul className="a2ui-pilha-lista">
            {itens.map((i: Block, k: number) => (
              <li key={k}><span className={`a2ui-pilha-cor a2ui-pilha-${k % 6}${i.calculado ? ' a2ui-pilha-resto' : ''}`} aria-hidden="true" />{i.rotulo}: <strong>{fmtNum(i.valor)}%</strong>{i.calculado ? ' (calculado: o que a notícia não detalha)' : ''}</li>
            ))}
          </ul>
        </div>
        {b.base && <Callout>Total: {b.base}</Callout>}
        <Fonte b={b} />
      </figure>
    );
  }
  return (
    <figure className="a2ui-block a2ui-proporcao">
      {b.titulo && <figcaption className="a2ui-title">{b.titulo}</figcaption>}
      {b.base && <Callout>Total: {b.base}</Callout>}
      <div className="a2ui-pilha" aria-hidden="true">
        {itens.map((i: Block, k: number) => <span key={k} className={`a2ui-pilha-${k % 6}${i.calculado ? ' a2ui-pilha-resto' : ''}`} style={{ width: `${i.valor}%` }} />)}
      </div>
      <ul className="a2ui-pilha-lista">
        {itens.map((i: Block, k: number) => (
          <li key={k}><span className={`a2ui-pilha-cor a2ui-pilha-${k % 6}${i.calculado ? ' a2ui-pilha-resto' : ''}`} aria-hidden="true" />{i.rotulo}: <strong>{fmtNum(i.valor)}%</strong>{i.calculado ? ' (calculado: o que a notícia não detalha)' : ''}</li>
        ))}
      </ul>
      <Fonte b={b} />
    </figure>
  );
}

// Simulador (#141): ilha interativa; sem JS mostra constantes, valores padrão e o resultado com eles.
function Simulador({ b }: { b: Block }) {
  return <SimuladorInterativo titulo={b.titulo} constantes={b.constantes} entradas={b.entradas} formula={b.formula} resultado={b.resultado} premissas={b.premissas || []} fonte={b.fonte} ligacoes={b.ligacoes} grafico={b.grafico} />;
}

// Diagrama (#142): colunas por nível (calculado na geração), cada nó com suas saídas em texto ("→ B, envia")
// e detalhe em <details> (abre com teclado, sem JS). Em tela estreita as colunas viram pilha: a ordem é a mesma.
function Diagrama({ b }: { b: Block }) {
  const nos: Block[] = Array.isArray(b.nos) ? b.nos : [];
  const conexoes: Block[] = Array.isArray(b.conexoes) ? b.conexoes : [];
  if (b.tipo === 'hierarquia') return <Hierarquia b={b} nos={nos} conexoes={conexoes} />;
  if (b.tipo === 'rede') return <Rede b={b} nos={nos} conexoes={conexoes} />;
  if (b.tipo === 'habilidades') return <HabilidadesInterativa titulo={b.titulo} nos={nos as any} conexoes={conexoes as any} />;
  const nome = new Map(nos.map((n) => [n.id, n.rotulo]));
  const total = Math.max(0, ...nos.map((n) => n.nivel ?? 0)) + 1;
  const etapa = b.tipo === 'arquitetura' ? 'Camada' : 'Etapa';
  return (
    <figure className="a2ui-block a2ui-diagrama">
      <figcaption className="a2ui-title">{b.titulo}</figcaption>
      <ol className="a2ui-diag-niveis">
        {Array.from({ length: total }, (_, nv) => (
          <li key={nv}>
            <h3 className="a2ui-diag-etapa">{etapa} {nv + 1}</h3>
            <ul>
              {nos.filter((n) => (n.nivel ?? 0) === nv).map((n) => {
                const saidas = conexoes.filter((k) => k.de === n.id);
                const corpo = saidas.length > 0 && (
                  <ul className="a2ui-diag-saidas">{saidas.map((k, i) => <li key={i}><Icon nome="seta" />{' '}<span className="sr-only">liga a </span>{nome.get(k.para)}{k.rotulo ? `: ${k.rotulo}` : ''}</li>)}</ul>
                );
                return (
                  <li key={n.id} className="a2ui-diag-no">
                    {n.detalhe ? (
                      <details><summary>{n.rotulo}</summary><p>{n.detalhe}</p></details>
                    ) : <strong>{n.rotulo}</strong>}
                    {corpo}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ol>
      {b.ciclo && <Callout>O processo volta ao começo: as etapas finais se repetem.</Callout>}
    </figure>
  );
}

// #204 TreeView: hierarquia como lista aninhada; cada ramo abre e fecha com <details> (teclado nativo, sem JS).
type Ramo = { no: Block; rotulo: string; filhos: Ramo[] };
function RamoArvore({ r }: { r: Ramo }) {
  const nome = <>{r.rotulo && <span className="a2ui-arvore-rel">{r.rotulo}: </span>}<strong>{r.no.rotulo}</strong></>;
  return (
    <li>
      {r.filhos.length ? (
        <details open>
          <summary>{nome} <span className="a2ui-arvore-qtd">({r.filhos.length})</span></summary>
          {r.no.detalhe && <p>{r.no.detalhe}</p>}
          <ul>{r.filhos.map((f) => <RamoArvore key={f.no.id} r={f} />)}</ul>
        </details>
      ) : (
        <>{nome}{r.no.detalhe && <p>{r.no.detalhe}</p>}</>
      )}
    </li>
  );
}
function Hierarquia({ b, nos, conexoes }: { b: Block; nos: Block[]; conexoes: Block[] }) {
  return (
    <figure className="a2ui-block a2ui-diagrama a2ui-arvore">
      <figcaption className="a2ui-title">{b.titulo}</figcaption>
      <ul>{(arvore(nos as any, conexoes as any) as Ramo[]).map((r) => <RamoArvore key={r.no.id} r={r} />)}</ul>
    </figure>
  );
}

// #204 NetworkGraph: SVG (SSR) + lista "quem liga a quem" com o tipo da relação em texto.
function Rede({ b, nos, conexoes }: { b: Block; nos: Block[]; conexoes: Block[] }) {
  const nome = new Map(nos.map((n) => [n.id, n.rotulo]));
  return (
    <figure className="a2ui-block a2ui-diagrama a2ui-rede">
      <figcaption className="a2ui-title">{b.titulo}</figcaption>
      <GrafoSvg titulo={b.titulo} nos={nos as any} arestas={conexoes as any} />
      <ul className="a2ui-rede-lista">
        {conexoes.map((k, i) => {
          const r = rotuloRelacao(k as any);
          return <li key={i}><strong>{nome.get(k.de)}</strong> <Icon nome="seta" /> <strong>{nome.get(k.para)}</strong>{r ? <span className="a2ui-arvore-rel">: {r}</span> : null}</li>;
        })}
      </ul>
      {nos.some((n) => n.detalhe) && (
        <dl className="a2ui-rede-detalhes">{nos.filter((n) => n.detalhe).map((n) => <div key={n.id}><dt>{n.rotulo}</dt><dd>{n.detalhe}</dd></div>)}</dl>
      )}
    </figure>
  );
}

// #204 TournamentBracket: uma coluna por fase (empilha no celular). Vencedor em negrito e com selo em texto
// ("venceu"), não só cor. Estado, placar orientado e campeão vêm calculados da geração.
const ESTADO_TOM: Record<string, Tom> = { encerrada: 'neutro', agendada: 'destaque', 'a definir': 'alerta' };
function Chaveamento({ b }: { b: Block }) {
  const fases: Block[] = Array.isArray(b.fases) ? b.fases : [];
  const lado = (p: Block, t: string) => {
    const venceu = p.vencedor === t;
    return (
      <p className={venceu ? 'a2ui-chave-venceu' : p.vencedor ? 'a2ui-chave-perdeu' : undefined}>
        {venceu ? <strong>{t}</strong> : <span>{t}</span>}
        {venceu && <Badge tom="sucesso">venceu</Badge>}
      </p>
    );
  };
  return (
    <section className="a2ui-block a2ui-chave" aria-label={b.titulo}>
      <h2 className="a2ui-title">{b.titulo}</h2>
      {b.torneio && <Callout>{b.torneio}</Callout>}
      <ol className="a2ui-chave-fases">
        {fases.map((f, i) => (
          <li key={i}>
            <h3 className="a2ui-diag-etapa">{f.nome}</h3>
            <ul>
              {f.partidas.map((p: Block, j: number) => (
                <li key={j} className="a2ui-chave-jogo">
                  {lado(p, p.a)}
                  {lado(p, p.b)}
                  <p className="a2ui-chave-meta">
                    <Badge tom={ESTADO_TOM[p.estado] || 'neutro'} variante="contorno">{p.estado}</Badge>
                    {p.placar && <span>Placar: {p.placar}</span>}
                    {p.data && <span>{p.data}</span>}
                  </p>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {b.campeao && <Callout tom="destaque">Campeão: <strong>{b.campeao}</strong></Callout>}
    </section>
  );
}

// #204 DraftSimulator: ilha de replay; sem JS, a tabela inteira na ordem do draft.
function Draft({ b }: { b: Block }) {
  return <DraftInterativo titulo={b.titulo} evento={b.evento} picks={Array.isArray(b.picks) ? b.picks : []} />;
}

// Fonte e período dos números (#79), como a notícia cita.
function Fonte({ b }: { b: Block }) {
  if (!b.fonte && !b.periodo) return null;
  return <Callout>{[b.periodo, b.fonte && `Fonte: ${b.fonte}`].filter(Boolean).join(' · ')}</Callout>;
}

// Série (#79): colunas no tempo, com o valor escrito em cada uma (legível sem JS e por leitor de tela).
// Série (#79/#139): colunas no tempo com o valor escrito em cada uma (legível sem JS e por leitor de tela), linha de
// tendência (sparkline SVG decorativa), lacunas marcadas como "sem dado" e resumo da tendência calculado pelo código.
const DIRECAO: Record<string, string> = { alta: 'Em alta', queda: 'Em queda', estavel: 'Estável', oscila: 'Oscila' };
function Sparkline({ valores }: { valores: (number | null)[] }) {
  const nums = valores.filter((v): v is number => typeof v === 'number');
  const max = Math.max(...nums);
  const min = Math.min(...nums);
  const x = (i: number) => (valores.length > 1 ? (i / (valores.length - 1)) * 100 : 50);
  const y = (v: number) => (max === min ? 15 : 28 - ((v - min) / (max - min)) * 26);
  // Lacuna quebra a linha (novo trecho depois dela).
  const d = valores.map((v, i) => (v === null ? '' : `${i && valores[i - 1] !== null ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`)).join(' ');
  return <svg className="a2ui-spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d={d} /></svg>;
}
function Serie({ b }: { b: Block }) {
  const valores = b.pontos.map((p: Block) => (typeof p.valor === 'number' ? p.valor : null));
  const max = Math.max(...valores.filter((v: number | null) => v !== null));
  const fmt = (v: number) => `${v.toLocaleString('pt-BR')}${b.unidade ? ` ${b.unidade}` : ''}`;
  const t = b.tendencia;
  return (
    <figure className="a2ui-block a2ui-serie">
      {b.titulo && <figcaption className="a2ui-title">{b.titulo}</figcaption>}
      {t && (
        <p className="a2ui-tendencia">
          <strong>{DIRECAO[t.direcao] || ''}</strong>
          {t.variacao && t.direcao !== 'estavel' ? ` · ${textoVariacao(t.variacao, b.unidade)} de ${b.pontos[0].rotulo} a ${b.pontos.at(-1).rotulo}` : ''}
          {t.direcao === 'oscila' && b.pontos[t.pico] ? ` · pico em ${b.pontos[t.pico].rotulo}` : ''}
          {t.lacunas ? ` · ${t.lacunas} período${t.lacunas > 1 ? 's' : ''} sem dado` : ''}
        </p>
      )}
      <Sparkline valores={valores} />
      <ol className="a2ui-serie-cols">
        {b.pontos.map((p: Block, k: number) => (
          <li key={k} className={p.valor === null ? 'a2ui-serie-lacuna' : undefined}>
            <strong>{p.valor === null ? 'sem dado' : fmt(p.valor)}</strong>
            <span className="a2ui-serie-col" aria-hidden="true" style={{ height: p.valor === null || !max ? '0%' : `${Math.max(3, (p.valor / max) * 100)}%` }} />
            <span className="a2ui-serie-label">{p.rotulo}</span>
          </li>
        ))}
      </ol>
      {t?.variacao && <Callout>Valores citados na notícia; tendência calculada pelo PopCrash.</Callout>}
      <Fonte b={b} />
    </figure>
  );
}

// Tabela e Cronologia são ilhas interativas (#53): ordenar/filtrar e navegar, com o mesmo HTML sem JS.
function Tabela({ b }: { b: Block }) {
  return <TabelaInterativa titulo={b.titulo} colunas={b.colunas} linhas={b.linhas} analise={b.analise} baseline={b.baseline} filtro={b.ligacoes?.filtro} filtroColuna={b.filtroColuna} />;
}

const TIPO: Record<string, string> = { filme: 'Ficha do filme', serie: 'Ficha da série', anime: 'Ficha do anime', documentario: 'Ficha do documentário' };
function FichaTitulo({ b }: { b: Block }) {
  const rows: [string, string | undefined][] = [
    ['Estreia', b.estreia], ['Onde ver', b.plataformas?.length ? b.plataformas.join(', ') : b.onde], ['Direção', b.direcao], ['Criação', b.criacao],
    ['Temporadas', b.temporadas], ['Episódios', b.episodios], ['Gênero', b.genero], ['Classificação', b.classificacao],
  ];
  return (
    <aside className="a2ui-block a2ui-ficha" aria-label={`Ficha de ${b.nome}`}>
      <p className="a2ui-kicker">{TIPO[b.tipo] ?? 'Ficha'}</p>
      <h2 className="a2ui-title">{b.nome}</h2>
      <dl>
        {rows.filter(([, v]) => v).map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>
    </aside>
  );
}

const iniciais = (nome: string) => String(nome).split(/\s+/).filter((w) => /^[\p{Lu}]/u.test(w)).map((w) => w[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join('');

function Elenco({ b }: { b: Block }) {
  return (
    <section className="a2ui-block a2ui-elenco">
      <h2 className="a2ui-title">{b.titulo}</h2>
      <ul>
        {b.pessoas.map((p: Block, i: number) => (
          <li key={i}>
            {p.foto ? (
              <Avatar className="a2ui-elenco-foto" src={p.foto.url} alt={p.nome} credito={p.foto.credito === 'TMDB' ? 'Foto: TMDB' : `Foto: ${p.foto.credito} (${p.foto.licenca})`} pagina={p.foto.pagina} />
            ) : (
              // Sem foto (Douglas, 14/12): iniciais no mesmo tamanho da foto, para o grid não quebrar.
              <span className="a2ui-elenco-iniciais" aria-hidden="true">{iniciais(p.nome)}</span>
            )}
            <div className="a2ui-elenco-nome"><strong>{p.nome}</strong>{p.papel && <span>{p.papel}</span>}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Personagens (#75): quem é quem, com a relação entre eles quando a fonte diz.
function Personagens({ b }: { b: Block }) {
  // #204: com 3 ou mais relações citadas, a rede entre os personagens vira um grafo (a lista continua embaixo).
  const ids = new Map(b.itens.map((p: Block, i: number) => [String(p.nome).toLowerCase(), `p${i}`]));
  const arestas = b.itens.filter((p: Block) => p.relacao && ids.has(String(p.relacao.com).toLowerCase()))
    .map((p: Block) => ({ de: ids.get(String(p.nome).toLowerCase()), para: ids.get(String(p.relacao.com).toLowerCase()), rotulo: p.relacao.tipo }));
  const ligados = new Set(arestas.flatMap((k: Block) => [k.de, k.para]));
  return (
    <section className="a2ui-block a2ui-personagens">
      <h2 className="a2ui-title">{b.titulo}</h2>
      {arestas.length >= 3 && (
        <GrafoSvg titulo={`Relações entre ${b.titulo.toLowerCase()}`} arestas={arestas as any}
          nos={b.itens.map((p: Block, i: number) => ({ id: `p${i}`, rotulo: p.nome })).filter((n: Block) => ligados.has(n.id))} />
      )}
      <ul>
        {b.itens.map((p: Block, i: number) => (
          <li key={i}>
            <strong>{p.nome}</strong>
            {p.relacao && <span className="a2ui-relacao">{p.relacao.tipo} {p.relacao.com}</span>}
            {p.descricao && <p>{p.descricao}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Cronologia({ b }: { b: Block }) {
  return <CronologiaInterativa titulo={b.titulo} eventos={b.eventos} modo={b.modo} />;
}

// #206: Calendar/ReleaseTimeline. SSR com <time datetime>; no navegador marca o que já saiu, mostra o horário no fuso
// do leitor e oferece o arquivo .ics (gerado no próprio navegador, sem servidor).
function Calendario({ b }: { b: Block }) {
  return <CalendarioInterativo titulo={b.titulo} itens={b.itens} />;
}

function Maratona({ b }: { b: Block }) {
  return <MaratonaInterativa titulo={b.titulo} ordem={b.ordem} itens={b.itens} />;
}

function Contagem({ b }: { b: Block }) {
  return <ContagemInterativa titulo={b.titulo} nome={b.nome} data={b.data} iso={b.iso} horario={b.horario} fuso={b.fuso} />;
}

// Galeria (Douglas, 14/12): carrossel de verdade, uma imagem grande por vez, setas e miniaturas, sem barra de
// rolagem. Rádios + CSS (mesmo padrão das Abas, sem JS): setas e miniaturas são <label> do rádio da imagem;
// no teclado, as setas do teclado trocam o rádio focado. Legenda = nome do título (galeria de vários títulos).
function Galeria({ b, slug }: { b: Block; slug?: string }) {
  const imagens: Block[] = b.imagens;
  const n = imagens.length;
  const nome = `galeria-${hash(`${slug || ''}|${b.titulo || ''}|${imagens.map((im) => im.url).join('|')}`)}`;
  const credito = (im: Block) => (
    <>{im.pagina ? <a href={im.pagina} rel="nofollow noopener" target="_blank">{im.credito}</a> : im.credito} · {im.licenca}</>
  );
  if (n < 2) {
    return (
      <section className="a2ui-block a2ui-galeria">
        {b.titulo && <h2 className="a2ui-title">{b.titulo}</h2>}
        {imagens[0] && <figure className="a2ui-gal-slide"><ZoomFigura i={{ url: imagens[0].url, alt: imagens[0].alt, width: 780, height: 439 }} /><figcaption>{credito(imagens[0])}</figcaption></figure>}
      </section>
    );
  }
  const id = (i: number) => `${nome}-${(i + n) % n}`;
  return (
    <section className="a2ui-block a2ui-galeria a2ui-gal" aria-label={b.titulo || 'Imagens'} aria-roledescription="carrossel">
      {b.titulo && <h2 className="a2ui-title">{b.titulo}</h2>}
      {imagens.map((im, i) => (
        <input key={i} type="radio" className="a2ui-gal-radio" name={nome} id={id(i)} defaultChecked={i === 0} aria-label={`Imagem ${i + 1} de ${n}${im.legenda ? `: ${im.legenda}` : ''}`} />
      ))}
      <div className="a2ui-gal-palco">
        {imagens.map((im, i) => (
          <figure key={i} className="a2ui-gal-slide" aria-roledescription="slide" aria-label={`${i + 1} de ${n}`}>
            <div className="a2ui-gal-quadro">
              <ZoomFigura i={{ url: im.url, alt: im.alt, width: 780, height: 439 }} priority={i === 0} />
              <label className="a2ui-gal-seta a2ui-gal-ant" htmlFor={id(i - 1)} aria-label="Imagem anterior"><span aria-hidden="true">‹</span></label>
              <label className="a2ui-gal-seta a2ui-gal-prox" htmlFor={id(i + 1)} aria-label="Próxima imagem"><span aria-hidden="true">›</span></label>
              <span className="a2ui-gal-contador" aria-hidden="true">{i + 1} / {n}</span>
            </div>
            <figcaption>
              {im.legenda && <strong className="a2ui-gal-legenda">{im.legenda}</strong>}
              <span className="a2ui-gal-credito">{credito(im)}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      <div className="a2ui-gal-miniaturas">
        {imagens.map((im, i) => (
          <label key={i} htmlFor={id(i)} className="a2ui-gal-mini" title={im.legenda || im.alt}>
            <img src={im.url} alt="" width={120} height={68} loading="lazy" decoding="async" />
            <span className="sr-only">{`Ver imagem ${i + 1}${im.legenda ? `: ${im.legenda}` : ''}`}</span>
          </label>
        ))}
      </div>
    </section>
  );
}

function Quiz({ b }: { b: Block }) {
  return <QuizInterativo titulo={b.titulo} perguntas={b.perguntas} />;
}

// Enquete precisa da matéria (slug) e do POLL_SALT para votar; sem eles (ex.: /admin) só mostra as opções.
const votacaoLigada = () => (process.env.POLL_SALT ?? '').length >= 32;
function Enquete({ b, slug }: { b: Block; slug?: string }) {
  return <EnqueteInterativa slug={votacaoLigada() ? slug : undefined} poll={pollKey(b.pergunta)} pergunta={b.pergunta} opcoes={b.opcoes} formato={b.formato} />;
}

// Secao (composição, #82): 2 ou 3 blocos do catálogo lado a lado (grid) ou em pilha; um nível só.
// Imagem de um slot (#148): já resolvida na geração (host permitido, alt, crédito, licença). Dimensões no HTML
// (sem salto de layout), lazy loading e decodificação assíncrona; crédito com link para a página de origem.
function Imagem({ i }: { i: Block }) {
  return (
    <figure className="a2ui-imagem">
      <ZoomFigura i={i as { url: string; alt: string; width?: number; height?: number }} />
      <figcaption>
        {i.ilustracao ? 'Ilustração gerada por IA · ' : ''}
        {i.pagina ? <a href={i.pagina} rel="noopener nofollow" target="_blank">{i.credito}</a> : i.credito} · {i.licenca}
      </figcaption>
    </figure>
  );
}
// Ilustração: imagem do assunto no meio do texto, logo depois do parágrafo que fala dele (legenda + crédito).
function Ilustracao({ b }: { b: Block }) {
  const i = b.imagem;
  return (
    <figure className="a2ui-ilustracao">
      <ZoomFigura i={{ url: i.url, alt: i.alt, width: 780, height: 439 }} />
      <figcaption>
        {b.legenda && <strong>{b.legenda}</strong>}
        <span>{i.pagina ? <a href={i.pagina} rel="noopener nofollow" target="_blank">{i.credito}</a> : i.credito} · {i.licenca}</span>
      </figcaption>
    </figure>
  );
}
const comImagem = (b: Block, node: JSX.Element) => (b.imagem?.url && b.component !== 'Ilustracao' ? <div className="a2ui-com-imagem"><Imagem i={b.imagem} />{node}</div> : node);

// Sinopse e Onde assistir (abas de informação): texto da IA conferido na fonte e serviços citados.
function Sinopse({ b }: { b: Block }) {
  return (
    <section className="a2ui-block a2ui-sinopse">
      <h2 className="a2ui-title">{b.titulo}{b.obra ? ` · ${b.obra}` : ''}</h2>
      <p>{b.texto}</p>
    </section>
  );
}

function OndeAssistir({ b }: { b: Block }) {
  return (
    <section className="a2ui-block a2ui-onde">
      <h2 className="a2ui-title">{b.titulo}{b.obra ? ` · ${b.obra}` : ''}</h2>
      <ul>
        {b.itens.map((o: Block, i: number) => (
          <li key={i}><strong>{o.servico}</strong>{o.regiao && <span> ({o.regiao})</span>}{o.data && <span> · desde {o.data}</span>}</li>
        ))}
      </ul>
      <Callout>Disponibilidade como informada na notícia; pode mudar por região.</Callout>
    </section>
  );
}

// #199 Mídia interativa. Toda figura chega resolvida (host permitido, alt, crédito, licença, dimensões): HTML com
// width/height (sem salto de layout), lazy, crédito com link. Zoom em todas (link para o original sem JS).
const Credito = ({ i }: { i: Block }) => (
  <>{i.ilustracao ? 'Ilustração gerada por IA · ' : ''}{i.pagina ? <a href={i.pagina} rel="noopener nofollow" target="_blank">{i.credito}</a> : i.credito} · {i.licenca}</>
);
const creditos = (figs: Block[]) => figs.filter((f, i, a) => a.findIndex((g) => g.credito === f.credito && g.licenca === f.licenca) === i);
const proporcao = (f: Block) => (f?.width && f?.height ? `${f.width} / ${f.height}` : '16 / 9');

// ImagemAnotada: a legenda numerada é o conteúdo (SSR, indexável, leitor de tela); o marcador sobre a imagem só aparece
// com coordenada gravada pelo /admin e é um link para o item da legenda (sem JS, :target destaca).
function ImagemAnotada({ b, slug }: { b: Block; slug?: string }) {
  const id = `anot-${hash(`${slug || ''}|${b.figura?.url}|${JSON.stringify(b.pontos || [])}`)}`;
  const pontos: Block[] = b.pontos || [];
  return (
    <figure className="a2ui-block a2ui-anotada" aria-labelledby={`${id}-t`}>
      <h2 className="a2ui-title" id={`${id}-t`}>{b.titulo}</h2>
      <div className="a2ui-anotada-img" style={{ aspectRatio: proporcao(b.figura) }}>
        <ZoomFigura i={b.figura} />
        {pontos.map((p, i) => (Number.isFinite(p.x) && Number.isFinite(p.y) ? (
          <a key={i} className="a2ui-ponto" href={`#${id}-${i + 1}`} style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }} aria-label={`Ponto ${i + 1}: ${p.rotulo}`}>{i + 1}</a>
        ) : null))}
      </div>
      <ol className="a2ui-anotada-legenda">
        {pontos.map((p, i) => <li key={i} id={`${id}-${i + 1}`}><strong>{p.rotulo}</strong> {p.texto}</li>)}
      </ol>
      <figcaption className="a2ui-credito"><Credito i={b.figura} /></figcaption>
    </figure>
  );
}

// Camadas (LayerExplorer) e ComparacaoImagens: mesma caixa com proporção fixa e camadas sobrepostas; rádio + CSS escolhe
// a camada (sem JS). Na comparação, o slider (ilha) sobrepõe as duas. Rótulos de texto, descrição no HTML.
function CaixaCamadas({ b, slug, slider }: { b: Block; slug?: string; slider: boolean }) {
  const camadas: Block[] = b.camadas || [];
  const nome = `cam-${hash(`${slug || ''}|${b.component}|${JSON.stringify(camadas.map((k) => k.figura?.url))}`)}`;
  return (
    <section className={`a2ui-block a2ui-camadas${slider ? ' a2ui-cmp' : ''}`} aria-label={b.titulo}>
      <h2 className="a2ui-title">{b.titulo}</h2>
      {camadas.map((_, i) => (
        <input key={i} type="radio" className="a2ui-aba-radio" name={nome} id={`${nome}-${i}`} defaultChecked={i === (slider ? 1 : 0)} aria-controls={`${nome}-c${i}`} />
      ))}
      <div className="a2ui-camadas-rotulos">
        {camadas.map((k, i) => <label key={i} htmlFor={`${nome}-${i}`}>{k.rotulo}</label>)}
      </div>
      <div className="a2ui-camadas-box" style={{ aspectRatio: proporcao(camadas[0]?.figura) }}>
        {camadas.map((k, i) => (
          <figure key={i} className="a2ui-camada" id={`${nome}-c${i}`}>
            <ZoomFigura i={k.figura} />
            <figcaption className="a2ui-camada-rotulo">{k.rotulo}</figcaption>
          </figure>
        ))}
        {slider && camadas.length === 2 && <SliderComparacao antes={camadas[0].rotulo} depois={camadas[1].rotulo} />}
      </div>
      {camadas.some((k) => k.descricao) && (
        <dl className="a2ui-camadas-desc">
          {camadas.filter((k) => k.descricao).map((k, i) => <div key={i}><dt>{k.rotulo}</dt><dd>{k.descricao}</dd></div>)}
        </dl>
      )}
      {b.legenda && <p className="a2ui-camadas-legenda">{b.legenda}</p>}
      <p className="a2ui-credito">{creditos(camadas.map((k) => k.figura)).map((f, i) => <span key={i}>{i ? ' · ' : ''}<Credito i={f} /></span>)}</p>
    </section>
  );
}
const Camadas = ({ b, slug }: { b: Block; slug?: string }) => <CaixaCamadas b={b} slug={slug} slider={false} />;
const ComparacaoImagens = ({ b, slug }: { b: Block; slug?: string }) => <CaixaCamadas b={b} slug={slug} slider />;

// Storyboard: lista ordenada (SSR) que vira faixa com rolagem horizontal; minutagem vira link para o momento no trailer.
function Storyboard({ b }: { b: Block }) {
  const quadros: Block[] = b.quadros || [];
  const comFigura = quadros.some((q) => q.figura);
  return (
    <section className={`a2ui-block a2ui-storyboard${comFigura ? '' : ' a2ui-storyboard-texto'}`} aria-label={b.titulo}>
      <h2 className="a2ui-title">{b.titulo}{b.obra ? ` · ${b.obra}` : ''}</h2>
      <ol className="a2ui-quadros">
        {quadros.map((q, i) => (
          <li key={i} className="a2ui-quadro">
            {comFigura && (q.figura ? <ZoomFigura i={q.figura} /> : <span className="a2ui-quadro-num" aria-hidden="true">{i + 1}</span>)}
            <p>
              {q.tempo && (b.videoId ? <TempoLink videoId={b.videoId} tempo={q.tempo} /> : <time className="a2ui-cena-tempo">{q.tempo}</time>)}
              {q.legenda}
            </p>
          </li>
        ))}
      </ol>
      {comFigura && <p className="a2ui-credito">{creditos(quadros.filter((q) => q.figura).map((q) => q.figura)).map((f, i) => <span key={i}>{i ? ' · ' : ''}<Credito i={f} /></span>)}</p>}
    </section>
  );
}

// #202 Panorama (360 equiretangular): faixa com altura fixa e rolagem lateral (teclado pelo foco); arraste com JS.
function Panorama({ b }: { b: Block }) {
  const f = b.figura;
  return (
    <figure className="a2ui-block a2ui-panorama">
      <h2 className="a2ui-title">{b.titulo}</h2>
      <div className="a2ui-panorama-moldura">
      <span className="a2ui-panorama-dica" aria-hidden="true">↔ Arraste ou role para os lados</span>
      <div className="a2ui-panorama-vista" tabIndex={0} role="region" aria-label={`Panorama: ${f.alt}. Role para os lados para ver em volta.`}>
        <img src={f.url} alt={f.alt} width={f.width} height={f.height} loading="lazy" decoding="async" draggable={false} />
        <ArrastePanorama />
      </div>
      </div>
      {b.legenda && <p className="a2ui-camadas-legenda">{b.legenda}</p>}
      <figcaption className="a2ui-credito"><a href={f.url} target="_blank" rel="noopener">Imagem inteira</a> · <Credito i={f} /></figcaption>
    </figure>
  );
}

// #202 Quadrinhos: páginas na ordem, uma por vez (mesma caixa e rádio + CSS das camadas), zoom em cada página.
function Quadrinhos({ b, slug }: { b: Block; slug?: string }) {
  const camadas = (b.paginas || []).map((p: Block, i: number) => ({ rotulo: `Página ${i + 1}`, figura: p }));
  return <CaixaCamadas b={{ ...b, titulo: `${b.titulo}${b.obra ? ` · ${b.obra}` : ''}`, camadas, component: 'Quadrinhos' }} slug={slug} slider={false} />;
}

// #202 Áudio (Spotify) e Modelo3D (Sketchfab): cartão no SSR com link oficial; player oficial só no clique.
function Audio({ b }: { b: Block }) {
  const link = `https://open.spotify.com/${b.tipo}/${b.midia}`;
  return (
    <section className="a2ui-block a2ui-audio" aria-label={`Áudio: ${b.titulo}`}>
      <EmbedSobDemanda src={`https://open.spotify.com/embed/${b.tipo}/${b.midia}`} titulo={b.titulo} rotulo="Ouvir aqui" classe="a2ui-embed-audio">
        {b.capa && <img src={b.capa} alt={`Capa: ${b.titulo}`} width={120} height={120} loading="lazy" decoding="async" />}
        <div>
          <p className="a2ui-kicker">Ouça</p>
          <p className="a2ui-embed-titulo">{b.titulo}</p>
          <p className="a2ui-credito">{b.autor ? `${b.autor} · ` : ''}<a href={link} target="_blank" rel="noopener noreferrer">Abrir no Spotify</a></p>
        </div>
      </EmbedSobDemanda>
    </section>
  );
}
function Modelo3D({ b }: { b: Block }) {
  const link = `https://sketchfab.com/models/${b.midia}`;
  return (
    <section className="a2ui-block a2ui-modelo3d" aria-label={`Modelo 3D: ${b.titulo}`}>
      <h2 className="a2ui-title">{b.titulo}</h2>
      <EmbedSobDemanda src={`https://sketchfab.com/models/${b.midia}/embed?autostart=1&ui_infos=0`} titulo={`Modelo 3D: ${b.titulo}`} rotulo="Girar em 3D" classe="a2ui-embed-3d">
        {b.capa ? <img src={b.capa} alt={`Prévia do modelo 3D: ${b.titulo}`} width={1024} height={576} loading="lazy" decoding="async" /> : <span className="a2ui-quadro-num" aria-hidden="true">3D</span>}
      </EmbedSobDemanda>
      <p className="a2ui-credito">{b.autor ? `Modelo de ${b.autor} · ` : ''}<a href={link} target="_blank" rel="noopener noreferrer">Abrir no Sketchfab</a></p>
    </section>
  );
}
// Instagram (Douglas, 15/12: "quero um embed mesmo"): o post oficial (iframe de embed do Instagram) aparece direto na
// matéria, com loading="lazy" (só carrega perto da tela) e caixa de altura fixa (sem CLS). Sem iframe (leitor de feed,
// bloqueio), fica o @autor, a legenda com crédito e o link oficial logo abaixo.
function Instagram({ b }: { b: Block }) {
  const link = `https://www.instagram.com/${b.tipo}/${b.midia}/`;
  const titulo = `Post no Instagram${b.autor ? ` de @${b.autor}` : ''}`;
  return (
    <section className="a2ui-block a2ui-instagram" aria-label={titulo}>
      <div className="a2ui-ig-card">
        <div className="a2ui-ig-dentro">
          <header className="a2ui-ig-topo">
            <span className="a2ui-ig-icone" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" /></svg>
            </span>
            <div className="a2ui-ig-quem">
              <strong>{b.autor ? `@${b.autor}` : 'Instagram'}</strong>
              <span>{b.tipo === 'reel' ? 'Reel no Instagram' : 'Post no Instagram'}</span>
            </div>
            <a className="a2ui-ig-btn" href={link} target="_blank" rel="noopener noreferrer">Ver no Instagram</a>
          </header>
          <iframe className="a2ui-ig-embed" src={`${link}embed/captioned/`} title={titulo} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allow="encrypted-media; fullscreen" />
        </div>
      </div>
    </section>
  );
}

// Social (Douglas, 17/12): post do X, Bluesky, TikTok, Reddit ou Threads citado na fonte. Embed oficial do provedor
// (iframe lazy, caixa de altura fixa, sem script de terceiros na página); sem iframe, fica o autor, o texto com
// crédito e o link oficial.
const REDE: Record<string, { nome: string; sigla: string; alto: number }> = {
  x: { nome: 'X', sigla: '𝕏', alto: 560 },
  bluesky: { nome: 'Bluesky', sigla: 'bsky', alto: 520 },
  tiktok: { nome: 'TikTok', sigla: '♪', alto: 740 },
  reddit: { nome: 'Reddit', sigla: 'r/', alto: 520 },
  threads: { nome: 'Threads', sigla: '@', alto: 560 },
};
function Social({ b }: { b: Block }) {
  const rede = REDE[b.provedor];
  const src = socialEmbedUrl(b.provedor, b.midia);
  if (!rede || !src) return <></>;
  const link = socialLink(b.provedor, b.midia, b.autor);
  const quem = b.autor ? `@${b.autor}` : b.nome || rede.nome;
  const titulo = `Post no ${rede.nome} de ${quem}`;
  return (
    <section className={`a2ui-block a2ui-social a2ui-social-${b.provedor}`} aria-label={titulo}>
      <div className="a2ui-social-card">
        <header className="a2ui-social-topo">
          <span className="a2ui-social-icone" aria-hidden="true">{rede.sigla}</span>
          <div className="a2ui-social-quem">
            <strong>{quem}</strong>
            <span>{b.nome && b.autor ? `${b.nome} · ` : ''}Post no {rede.nome}</span>
          </div>
          <a className="a2ui-social-btn" href={link} target="_blank" rel="noopener noreferrer">Ver no {rede.nome}</a>
        </header>
        <iframe className="a2ui-social-embed" style={{ height: rede.alto }} src={src} title={titulo} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" allow="encrypted-media; fullscreen" />
        {b.texto && <noscript><blockquote className="a2ui-social-texto">{b.texto} <cite>{quem}</cite></blockquote></noscript>}
      </div>
    </section>
  );
}

// Abas (#197, navegação): rádios + CSS, sem JS. O HTML traz todas as abas (SEO e leitor de tela leem tudo);
// sem CSS, os painéis aparecem em sequência. Cada painel é um bloco ou uma Secao (composição completa).
// Nome do grupo estável (hash do conteúdo) para o SSR e a hidratação.
const hash = (t: string) => { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const NAVS = new Set([...CONTAINERS].filter((n) => isNav(n)));
const paineis = (b: Block) => (b.filhos || []).map((f: Block) => ({ f, C: catalogo(f.component), rotulo: rotuloNoContainer(b.component, f) }))
  .filter((x: Block) => x.C && x.rotulo && !NAVS.has(x.f.component));
const conteudo = (f: Block, C: (p: { b: Block; slug?: string }) => JSX.Element, slug?: string) => (CONTAINERS.has(f.component) ? <C b={f} slug={slug} /> : comImagem(f, <C b={f} slug={slug} />));
const nomeGrupo = (pre: string, b: Block, slug?: string) => `${pre}-${hash(`${slug || ''}|${b.titulo || ''}|${JSON.stringify(b.filhos || [])}`)}`;

// Abas de rádio + CSS (sem JS), compartilhadas por Abas (#197) e Perspectivas (#206): mesmo HTML e mesmo CSS.
// extra: nó depois dos rádios (ex.: AbasLigadas do runtime #208, que troca a aba pelo estado).
export function RadioTabs({ nome, titulo, padrao = 'Informações', className, paineis, extra }: { nome: string; titulo?: string; padrao?: string; className: string; paineis: { rotulo: string; node: ReactNode }[]; extra?: ReactNode }) {
  return (
    <section className={['a2ui-block a2ui-abas', className].filter(Boolean).join(' ')} aria-label={titulo || padrao}>
      {titulo && <h2 className="a2ui-title">{titulo}</h2>}
      {paineis.map((_, i) => (
        <input key={i} type="radio" className="a2ui-aba-radio" name={nome} id={`${nome}-${i}`} defaultChecked={i === 0} aria-controls={`${nome}-p${i}`} />
      ))}
      {extra}
      <div className="a2ui-abas-rotulos">
        {paineis.map((p, i) => <label key={i} htmlFor={`${nome}-${i}`}>{p.rotulo}</label>)}
      </div>
      <div className="a2ui-abas-paineis">
        {paineis.map((p, i) => <div key={i} className="a2ui-aba-painel" id={`${nome}-p${i}`}>{p.node}</div>)}
      </div>
    </section>
  );
}

// Abas e Passos usam o mesmo padrão de rádios (RadioTabs); Passos numera os rótulos e mostra "Próximo" no fim de cada painel.
function Radios({ b, slug, passos }: { b: Block; slug?: string; passos?: boolean }) {
  const filhos = paineis(b);
  const nome = nomeGrupo(passos ? 'passos' : 'abas', b, slug);
  const ligadas = !passos && b.ligacoes?.aba && <AbasLigadas v={b.ligacoes.aba} alvo={Object.fromEntries(filhos.map((x: Block, i: number) => [normEstado(x.rotulo), `${nome}-${i}`]))} />;
  return (
    <RadioTabs nome={nome} titulo={b.titulo} padrao={passos ? 'Passo a passo' : 'Informações'} className={passos ? 'a2ui-passos' : ''} extra={ligadas} paineis={filhos.map(({ f, C, rotulo }: Block, i: number) => ({
      rotulo: passos ? `${i + 1}. ${rotulo}` : rotulo,
      node: (
        <>
          {passos && <p className="a2ui-passo-n">Passo {i + 1} de {filhos.length}</p>}
          {conteudo(f, C, slug)}
          {passos && i + 1 < filhos.length && <label className="a2ui-passo-prox" htmlFor={`${nome}-${i + 1}`}>Próximo: {filhos[i + 1].rotulo}</label>}
        </>
      ),
    }))} />
  );
}

// ---- #206: narrativa editorial e cobertura ao vivo ----

// Spoiler opt-in sem JS (<details>), usado pelo bloco Spoiler e pelos resumos de Episodios.
function SpoilerReveal({ aviso, children }: { aviso: string; children: ReactNode }) {
  return <details className="a2ui-spoiler"><summary>{aviso}</summary>{children}</details>;
}
function Spoiler({ b }: { b: Block }) {
  const aviso = Object.hasOwn(SPOILER_AVISO, b.tipo) ? SPOILER_AVISO[b.tipo as keyof typeof SPOILER_AVISO] : SPOILER_AVISO.trama;
  return (
    <section className="a2ui-block a2ui-spoiler-bloco" aria-label={`Spoiler${b.obra ? ` de ${b.obra}` : ''}`}>
      <h2 className="a2ui-title"><Badge tom="alerta">Spoiler</Badge> {b.obra || 'Contém revelações'}</h2>
      <SpoilerReveal aviso={`${aviso}: toque para ler`}><p>{b.texto}</p></SpoilerReveal>
    </section>
  );
}
const Abas = ({ b, slug }: { b: Block; slug?: string }) => <Radios b={b} slug={slug} />;
const Passos = ({ b, slug }: { b: Block; slug?: string }) => <Radios b={b} slug={slug} passos />;

// Acordeao (#197): <details> nativo, tudo fechado; o conteúdo está no HTML (SEO e busca da página acham).
function Acordeao({ b, slug }: { b: Block; slug?: string }) {
  return (
    <section className="a2ui-block a2ui-acordeao" aria-label={b.titulo || 'Mais detalhes'}>
      {b.titulo && <h2 className="a2ui-title">{b.titulo}</h2>}
      {paineis(b).map(({ f, C, rotulo }: Block, i: number) => (
        <details key={i} className="a2ui-acordeao-item">
          <summary>{rotulo}</summary>
          <div className="a2ui-acordeao-painel">{conteudo(f, C, slug)}</div>
        </details>
      ))}
    </section>
  );
}

// Carrossel (#197): lista com scroll-snap, rolável por teclado (região focável) e links 1..N; sem JS.
function Carrossel({ b, slug }: { b: Block; slug?: string }) {
  const filhos = paineis(b);
  const nome = nomeGrupo('carrossel', b, slug);
  return (
    <section className="a2ui-block a2ui-carrossel" aria-label={b.titulo || 'Carrossel'} aria-roledescription="carrossel">
      {b.titulo && <h2 className="a2ui-title">{b.titulo}</h2>}
      <ol className="a2ui-carrossel-trilho" tabIndex={0} aria-label={`${filhos.length} cartões; role para o lado`}>
        {filhos.map(({ f, C, rotulo }: Block, i: number) => (
          <li key={i} id={`${nome}-${i}`} className="a2ui-carrossel-item" aria-label={`${i + 1} de ${filhos.length}: ${rotulo}`}>{conteudo(f, C, slug)}</li>
        ))}
      </ol>
      <nav className="a2ui-carrossel-pontos" aria-label="Ir para o cartão">
        {filhos.map((x: Block, i: number) => <a key={i} href={`#${nome}-${i}`} aria-label={`${i + 1}: ${x.rotulo}`}>{i + 1}</a>)}
      </nav>
    </section>
  );
}

// Mapa (#208): pontos com coordenadas do Wikidata (código) sobre a base Natural Earth; lista como alternativa.
function Mapa({ b }: { b: Block }) {
  return <MapaInterativo titulo={b.titulo} locais={b.locais} camada={b.ligacoes?.camada} />;
}

// Controle (#208): escolha do leitor lida por outros blocos (Tabela, Simulador, Abas) pelo runtime de estado.
function Controle({ b }: { b: Block }) {
  return <ControleInterativo rotulo={b.rotulo} v={b.var} tipo={b.tipo} inicial={b.inicial} min={b.min} max={b.max} passo={b.passo} unidade={b.unidade} opcoes={b.opcoes} />;
}

// Perspectivas (StoryExplorer): ângulos pré-produzidos na geração, nas mesmas abas de rádio do Abas.
function Perspectivas({ b, slug }: { b: Block; slug?: string }) {
  const nome = `persp-${hash(`${slug || ''}|${JSON.stringify(b.angulos || [])}`)}`;
  return (
    <RadioTabs nome={nome} titulo={b.titulo} className="a2ui-perspectivas" paineis={(b.angulos || []).map((a: Block) => ({
      rotulo: Object.hasOwn(ANGULOS, a.angulo) ? ANGULOS[a.angulo as keyof typeof ANGULOS] : a.angulo, node: <p>{a.texto}</p>,
    }))} />
  );
}

// Glossário: <dl> com âncora por termo (#g-<termo>); com JS, busca quando há 5+ termos.
function Glossario({ b }: { b: Block }) {
  return <GlossarioInterativo titulo={b.titulo} termos={b.termos} />;
}

// AoVivo (LiveBlog): entradas gravadas no SSR (mais nova primeiro); com a página aberta, a ilha busca as novas.
function AoVivo({ b, slug }: { b: Block; slug?: string }) {
  return <AoVivoInterativo slug={slug} titulo={b.titulo} evento={b.evento} status={b.status} atualizado={b.atualizado} entradas={b.entradas} />;
}

// Secao (#82, #196): 2 a 4 blocos num layout (grid, stack, row, split, bento, overlay), escolhido pelo código.
// Mobile primeiro: os filhos empilham e ficam lado a lado só quando o CONTAINER tem largura (container query),
// então a mesma Secao funciona no corpo da matéria e dentro de uma aba. Ordem do DOM = ordem visual (slots).
// Overlay: imagem atrás e blocos opacos por cima (contraste do bloco, não da foto); sem imagem, vira stack.
const classesSecao = (b: Block, layout: string) => [
  'a2ui-secao', `a2ui-secao-${layout}`, `a2ui-secao-n${(b.filhos || []).length}`, layout === 'stack' && 'a2ui-secao-lista',
  b.quebra && `a2ui-quebra-${b.quebra}`, b.alinhar && `a2ui-alinhar-${b.alinhar}`,
  layout === 'split' && b.proporcao && `a2ui-prop-${String(b.proporcao).replace(':', '-')}`,
].filter(Boolean).join(' ');

function SecaoFilhos({ b, slug, slots }: { b: Block; slug?: string; slots: string[] }) {
  return (
    <div className="a2ui-secao-filhos">
      {(b.filhos || []).map((f: Block, i: number) => {
        const C = CONTAINERS.has(f.component) ? undefined : catalogo(f.component);
        return C ? <div className="a2ui-secao-item" data-slot={slots[i] || 'item'} key={i}>{comImagem(f, <C b={f} slug={slug} />)}</div> : null;
      })}
    </div>
  );
}

function Secao({ b, slug }: { b: Block; slug?: string }) {
  const pedido = normLayout(b.layout) || 'grid';
  const overlay = pedido === 'overlay' && Boolean(b.imagem?.url);
  const layout = pedido === 'overlay' && !overlay ? 'stack' : pedido;
  const filhos = <SecaoFilhos b={b} slug={slug} slots={slotsDe(layout)} />;
  return (
    <section className={classesSecao(b, layout)} aria-label={b.titulo || undefined}>
      {b.titulo && <h3>{b.titulo}</h3>}
      {overlay ? <div className="a2ui-secao-palco"><Imagem i={b.imagem} />{filhos}</div> : <>{b.imagem?.url && <Imagem i={b.imagem} />}{filhos}</>}
    </section>
  );
}

const CATALOG: Record<string, (p: { b: Block; slug?: string }) => JSX.Element> = {
  Secao, Ranking, Notas, Precos, Citacao, Personagens, Contagem, Serie, Maratona, Rumores, Requisitos, Recomendacoes, Episodios, Premiacao, HistoricoPrecos, Guia, Patches, TierList, Objetos, Cenas, Variacao, Proporcao, Medidor, BarrasEmpilhadas, Simulador, Diagrama, Sinopse, OndeAssistir, Abas, Acordeao, Carrossel, Passos, Controle, Mapa, Checklist, Decisao, Chaveamento, Draft, ImagemAnotada, ComparacaoImagens, Camadas, Storyboard, Panorama, Quadrinhos, Audio, Modelo3D, Instagram, Social,
  Codigo, Terminal, Formula, Telas, Gamut, Memoria, Tokens, Especificacoes, AoVivo, Spoiler, Perspectivas, Glossario,
  FichaJogo, Trailer, Comparacao, Destaques, Numeros, Barras, Tabela, FichaTitulo, Elenco, Cronologia, Calendario, Galeria, Ilustracao, Quiz, Enquete,
  Linhas, Radar, MapaCalor, Treemap, Dispersao, Cascata, Histograma, CustoDetalhado, Fluxos, Produto, Download,
};

// Só componentes próprios do catálogo (nada de __proto__/constructor vindo do conteúdo gravado).
const catalogo = (name: unknown) => (typeof name === 'string' && Object.hasOwn(CATALOG, name) ? CATALOG[name] : undefined);

// No /admin, cada bloco mostra os trechos da fonte que o sustentam (evidências gravadas na geração).
export const renderBlock = (b: Block, key: number | string, evidence = false, slug?: string) => {
  const C = catalogo(b.component);
  if (!C) return null;
  return (
    <div className="a2ui" key={key}>
      {CONTAINERS.has(b.component) ? <C b={b} slug={slug} /> : comImagem(b, <C b={b} slug={slug} />)}
      {evidence && (
        <details className="a2ui-evid">
          <summary>{b.evidencias?.length ? `Evidências (${b.evidencias.length})` : 'Sem evidência gravada'}</summary>
          <ul>{(b.evidencias || []).map((e: string, i: number) => <li key={i}>{e}</li>)}</ul>
        </details>
      )}
    </div>
  );
};

// Texto com os blocos no meio, como numa resposta de chat: cada bloco entra depois do parágrafo "apos";
// sem "apos", os blocos são espalhados pelo texto. nodes = saída de renderContent (nós de topo).
// Conta parágrafos e listas; subtítulo não conta (bloco nunca fica entre o <h2> e o texto dele).
const isParagraph = (n: ReactNode) => isValidElement(n) && !['h2', 'h3'].includes(n.type as string);

export function MateriaBody({ nodes, blocks, evidence = false, slug }: { nodes: ReactNode[]; blocks: Block[]; evidence?: boolean; slug?: string }) {
  const total = nodes.filter(isParagraph).length;
  // Destaques ("Em resumo") vai para o topo, logo depois do 1º parágrafo, e antes dos outros blocos dali.
  const at = blocks.map((b, i) => b.component === 'Destaques' ? Math.min(1, total) : (Number.isInteger(b.apos) ? Math.min(b.apos, total) : Math.round(((i + 1) * total) / (blocks.length + 1))));
  const out: ReactNode[] = [];
  let text: ReactNode[] = [];
  const flush = () => {
    if (text.length) out.push(<div className="prose" key={`t${out.length}`}>{text}</div>);
    text = [];
  };
  const ordem = blocks.map((_, i) => i).sort((a, b) => Number(blocks[b].component === 'Destaques') - Number(blocks[a].component === 'Destaques'));
  const blocksAt = (n: number) => ordem.forEach((i) => {
    const b = blocks[i];
    if (at[i] !== n) return;
    flush();
    out.push(renderBlock(b, `b${i}`, evidence, slug));
  });
  blocksAt(0);
  let seen = 0;
  for (const n of nodes) {
    text.push(n);
    if (isParagraph(n)) blocksAt(++seen);
  }
  flush();
  // #208: com variáveis publicadas (Controle etc.), a matéria ganha o runtime de estado; sem elas, nada muda.
  const inicial = estadoInicial(blocks) as Record<string, number | string>;
  return Object.keys(inicial).length ? <EstadoProvider inicial={inicial}>{out}</EstadoProvider> : <>{out}</>;
}
