import type { ReactNode } from 'react';
import { hrefSeguro } from '../../lib/href-seguro';

// Primitivas do Design System para os blocos A2UI (#200). Sem hooks nem estado: servem ao SSR (A2uiBlocks) e às
// ilhas interativas (A2uiInteractive). Regra: cada primitiva gera o mesmo elemento HTML que o bloco já usava
// (mesma semântica, mesmos atributos de acessibilidade); a classe .a2ui-<primitiva> traz o estilo comum, com os
// tokens de globals.css (seção #200), e a classe antiga do bloco continua no elemento para os ajustes dele.

type Cls = string | false | null | undefined;
export const cx = (...c: Cls[]) => c.filter(Boolean).join(' ');


// Badge: rótulo curto de status ou tipo. O significado sempre está no texto; a cor só reforça.
export type Tom = 'neutro' | 'destaque' | 'alerta' | 'sucesso' | 'perigo';
export type Variante = 'solido' | 'contorno' | 'texto';
export function Badge({ tom = 'neutro', variante = 'solido', as: Tag = 'span', className, children }: {
  tom?: Tom; variante?: Variante; as?: 'span' | 'em'; className?: string; children: ReactNode;
}) {
  return <Tag className={cx('a2ui-badge', `a2ui-badge-${variante}`, `a2ui-tom-${tom}`, className)}>{children}</Tag>;
}

// Avatar: foto de pessoa com crédito (TMDB etc.). Dimensões no HTML (sem salto de layout), lazy.
export function Avatar({ src, alt, credito, pagina, width = 92, height = 138, className }: {
  src: string; alt: string; credito: string; pagina?: string; width?: number; height?: number; className?: string;
}) {
  return (
    <figure className={cx('a2ui-avatar', className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} width={width} height={height} loading="lazy" decoding="async" />
      <figcaption>{hrefSeguro(pagina) ? <a href={hrefSeguro(pagina)} rel="nofollow noopener" target="_blank">{credito}</a> : credito}</figcaption>
    </figure>
  );
}

// Chip: botão de alternância (filtro, escolha). Estado em aria-pressed, alvo de toque ≥ 32px.
export function Chip({ ativo, onClick, className, children }: { ativo: boolean; onClick: () => void; className?: string; children: ReactNode }) {
  return <button type="button" className={cx('a2ui-chip', className)} aria-pressed={ativo} onClick={onClick}>{children}</button>;
}

// ProgressBar: barra proporcional decorativa (aria-hidden). O valor tem que estar escrito em texto ao lado.
// pct de 0 a 100; minimo garante que valores pequenos continuem visíveis.
export function ProgressBar({ pct, minimo = 2, secundaria = false }: { pct: number; minimo?: number; secundaria?: boolean }) {
  return (
    <span className="a2ui-bar-track" aria-hidden="true">
      <span className={secundaria ? 'a2ui-bar a2ui-bar-antes' : 'a2ui-bar'} style={{ width: `${Math.max(minimo, pct)}%` }} />
    </span>
  );
}

// Rating: nota como a fonte escreveu ("8/10", "92%") com barra na escala dela. Nunca nota própria do PopCrash.
export const textoNota = (nota: string | number, escala?: string | number) => {
  const n = String(nota);
  return `${n}${escala && !n.includes('/') && !n.includes('%') ? `/${escala}` : ''}`;
};
export function Rating({ nota, escala, pct }: { nota: string | number; escala?: string | number; pct?: number }) {
  return (
    <>
      {typeof pct === 'number' && <ProgressBar pct={pct} />}
      <strong>{textoNota(nota, escala)}</strong>
    </>
  );
}

// Callout: nota curta de contexto. "nota" = de onde vêm os dados/limitações; "destaque" = conclusão calculada.
export function Callout({ tom = 'nota', className, children }: { tom?: 'nota' | 'destaque'; className?: string; children: ReactNode }) {
  return <p className={cx('a2ui-callout', tom === 'nota' ? 'a2ui-nota-fonte' : 'a2ui-callout-destaque', className)}>{children}</p>;
}

// Divider: separação temática entre partes de uma composição (layouts do #196).
export function Divider() {
  return <hr className="a2ui-divider" />;
}

// Icon: glifo decorativo (aria-hidden). O sentido vai em texto ao lado ou em rótulo do elemento pai.
const GLIFO = { play: '▶', alta: '▲', queda: '▼', estavel: '■', seta: '→' } as const;
export type IconeNome = keyof typeof GLIFO;
export function Icon({ nome, className }: { nome: IconeNome; className?: string }) {
  return <span className={cx('a2ui-icon', className)} aria-hidden="true">{GLIFO[nome]}</span>;
}

// EmptyState: o que mostrar quando não há itens (ou o leitor ainda não escolheu). aoVivo anuncia a mudança.
export function EmptyState({ aoVivo = false, children }: { aoVivo?: boolean; children: ReactNode }) {
  return <p className="a2ui-vazio a2ui-nota-fonte" {...(aoVivo ? { 'aria-live': 'polite' as const } : {})}>{children}</p>;
}

// StatCard: número grande com o rótulo. O número vem da matéria; o código só formata.
// grafico: linha pequena do mesmo número no tempo (sparkline), decorativa; o valor segue em texto.
export function StatCard({ valor, rotulo, grafico }: { valor: ReactNode; rotulo: ReactNode; grafico?: ReactNode }) {
  return (
    <div className="a2ui-stat">
      <strong>{valor}</strong>
      <span>{rotulo}</span>
      {grafico}
    </div>
  );
}

// LinkCard: item de lista que leva a outra página (título com link, descrição e metadados).
export function LinkCard({ href, titulo, descricao, meta }: { href: string; titulo: string; descricao?: ReactNode; meta?: string }) {
  return (
    <li className="a2ui-linkcard">
      {hrefSeguro(href) ? <a href={hrefSeguro(href)}><strong>{titulo}</strong></a> : <strong>{titulo}</strong>}
      {descricao && <span>{descricao}</span>}
      {meta && <small>{meta}</small>}
    </li>
  );
}

// Skeleton: só para conteúdo assíncrono (resultado de enquete etc.), nunca no SSR de conteúdo da matéria.
// role=status com rótulo em texto; animação some com prefers-reduced-motion.
export function Skeleton({ linhas = 3, rotulo = 'Carregando' }: { linhas?: number; rotulo?: string }) {
  return (
    <div className="a2ui-skeleton" role="status" aria-label={rotulo}>
      {Array.from({ length: Math.max(1, Math.min(linhas, 8)) }, (_, i) => <span key={i} aria-hidden="true" />)}
    </div>
  );
}

// CampoBusca (#205): filtro de texto com rótulo visível (Tabela, Recomendacoes, Objetos, Checklist). Só nas ilhas.
export function CampoBusca({ valor, onChange, rotulo = 'Filtrar', placeholder = 'Digite para filtrar' }: {
  valor: string; onChange: (v: string) => void; rotulo?: string; placeholder?: string;
}) {
  return (
    <label className="a2ui-filtro">
      <span>{rotulo}</span>
      <input type="search" value={valor} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </label>
  );
}

// BotaoReset (#205): volta o bloco ao estado inicial (ordem, filtros, progresso, escolhas). Texto diz o que limpa.
export function BotaoReset({ onClick, children = 'Recomeçar' }: { onClick: () => void; children?: ReactNode }) {
  return <button type="button" className="a2ui-reset" onClick={onClick}>{children}</button>;
}
