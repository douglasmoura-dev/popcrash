import Link from 'next/link';
import { renderBlock } from '@/components/A2uiBlocks';
import type { HubModulo } from '@/lib/category-hub';

// Painel da categoria (#269): módulos A2UI montados no servidor com dados das matérias publicadas.
// Itens viram links internos para a matéria de origem (bom para o leitor e para a busca); sem JS.
export function CategoryHub({ label, modulos }: { label: string; modulos: HubModulo[] }) {
  if (!modulos.length) return null;
  return (
    <section className="hub" aria-labelledby="hub-titulo">
      <div className="section-head">
        <h2 id="hub-titulo">Painel de {label}</h2>
      </div>
      <div className="hub-grid">
        {modulos.map((m) => (
          <section key={m.id} className={m.blocos?.length ? 'hub-mod hub-mod-largo' : 'hub-mod a2ui-block'} aria-labelledby={`hub-${m.id}`}>
            <p className="a2ui-kicker">{m.descricao}</p>
            <h3 id={`hub-${m.id}`} className="a2ui-title">{m.titulo}</h3>
            {m.itens?.length ? (
              <ul className="hub-lista">
                {m.itens.map((i, k) => (
                  <li key={k} className={i.fonte.capa ? 'hub-item hub-item-capa' : 'hub-item'}>
                    {i.fonte.capa && <img src={i.fonte.capa} alt="" className="hub-capa" width={64} height={64} loading="lazy" decoding="async" />}
                    <div className="hub-texto">
                      {i.data && <span className="hub-data">{i.data}</span>}
                      <Link href={`/posts/${i.fonte.slug}`} className="hub-nome" title={i.fonte.title}>
                        {i.titulo}
                      </Link>
                      {i.detalhe && <span className="hub-detalhe">{i.detalhe}</span>}
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
            {m.blocos?.map((x, k) => (
              <div key={k} className="hub-bloco">
                {renderBlock(x.b, `${m.id}-${k}`, false, x.fonte.slug)}
                <Link href={`/posts/${x.fonte.slug}`} className="hub-fonte">
                  Da matéria: {x.fonte.title}
                </Link>
              </div>
            ))}
          </section>
        ))}
      </div>
    </section>
  );
}
