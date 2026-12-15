// #198 Visualizações de dados do catálogo A2UI: Linhas (multilinha e área), Radar, MapaCalor, Treemap, Dispersao,
// Cascata e Histograma. Renderização só no servidor, sem JS e sem lib de gráfico: SVG inline com <title> (resumo em
// texto) + <table> com os mesmos dados (em <details>, no HTML para leitor de tela e busca). Série diferenciada por
// traço e marcador, não só por cor. Cálculos (escala, níveis, treemap, correlação, cascata) em quant-charts.mjs.
import type React from 'react';
import { escala, treemap, faixaNum } from '../../../scripts/quant-charts.mjs';
import { textoVariacao, fmt } from '../../../scripts/quant.mjs';

type Block = Record<string, any>;

// Número curto para eixo ("1,4 mi", "250 mil"); o valor exato fica na tabela.
export function curto(v: number) {
  const a = Math.abs(v);
  if (a >= 1e9) return `${fmt(v / 1e9)} bi`;
  if (a >= 1e6) return `${fmt(v / 1e6)} mi`;
  if (a >= 1e4) return `${fmt(v / 1e3)} mil`;
  return fmt(v);
}
// Valor com unidade: moeda antes, % colado, resto depois.
const MOEDA = /^(R\$|US\$|\$|€|£)\s*/;
export function comUnidade(v: number, unidade = '') {
  const m = unidade.match(MOEDA);
  const resto = m ? unidade.slice(m[0].length) : unidade;
  const n = v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const corpo = resto === '%' ? `${n}%` : resto ? `${n} ${resto}` : n;
  return m ? `${m[1]} ${corpo}` : corpo;
}
const corta = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

function Fonte({ b, calculo }: { b: Block; calculo?: string }) {
  const partes = [calculo, b.periodo, b.fonte && `Fonte: ${b.fonte}`].filter(Boolean);
  return partes.length ? <p className="a2ui-nota-fonte">{partes.join(' · ')}</p> : null;
}

// Tabela acessível com os dados do gráfico (mesmo HTML com ou sem JS).
function Dados({ cab, linhas, legenda }: { cab: string[]; linhas: (string | number)[][]; legenda: string }) {
  return (
    <details className="a2ui-dados">
      <summary>Ver os dados em tabela</summary>
      <div className="a2ui-dados-wrap">
        <table>
          <caption className="sr-only">{legenda}</caption>
          <thead><tr>{cab.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr></thead>
          <tbody>{linhas.map((l, i) => <tr key={i}>{l.map((x, j) => (j ? <td key={j}>{x}</td> : <th key={j} scope="row">{x}</th>))}</tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}

// Legenda das séries: amostra do traço + marcador (forma) + nome.
const MARCAS = ['circulo', 'quadrado', 'triangulo', 'losango'];
function Marcador({ k, x, y, r = 3.5 }: { k: number; x: number; y: number; r?: number }) {
  const m = MARCAS[k % 4];
  if (m === 'circulo') return <circle cx={x} cy={y} r={r} />;
  if (m === 'quadrado') return <rect x={x - r} y={y - r} width={r * 2} height={r * 2} />;
  if (m === 'triangulo') return <polygon points={`${x},${y - r - 1} ${x + r + 1},${y + r} ${x - r - 1},${y + r}`} />;
  return <polygon points={`${x},${y - r - 1} ${x + r + 1},${y} ${x},${y + r + 1} ${x - r - 1},${y}`} />;
}
function Legenda({ nomes }: { nomes: string[] }) {
  if (nomes.length < 2) return null;
  return (
    <ul className="a2ui-legenda" aria-hidden="true">
      {nomes.map((n, k) => (
        <li key={k} className={`a2ui-s${k % 4}`}>
          <svg viewBox="0 0 28 10" width="28" height="10"><line x1="1" y1="5" x2="27" y2="5" /><Marcador k={k} x={14} y={5} r={3} /></svg>
          {n}
        </li>
      ))}
    </ul>
  );
}

// ---------- Linhas (multilinha e área) ----------
const W = 320;
const DIRECAO: Record<string, string> = { alta: 'em alta', queda: 'em queda', estavel: 'estável', oscila: 'oscila' };
// Marcos do assunto (linha-do-tempo.mjs): cada série no seu eixo (esquerda e direita), do zero, com o valor escrito
// em cada ponto. Série de 1 ponto vira só o marcador com o número.
function LinhasMarcos({ b }: { b: Block }) {
  const rotulos: string[] = b.rotulos || [];
  const series: Block[] = b.series || [];
  const H = 200, L = 44, R = series.length > 1 ? 44 : 12, T = 24, B = 26;
  const x = (i: number) => L + (rotulos.length > 1 ? (i / (rotulos.length - 1)) * (W - L - R) : (W - L - R) / 2);
  const escalas = series.map((s) => escala([0, ...s.valores.filter((v: number | null) => v !== null)]));
  const y = (k: number, v: number) => { const e = escalas[k]; return T + (1 - (v - e.min) / (e.max - e.min)) * (H - T - B); };
  const caminho = (k: number, vs: (number | null)[]) => vs.map((v, i) => (v === null ? null : [x(i), y(k, v)])).filter(Boolean)
    .map((p, j) => `${j ? 'L' : 'M'}${(p as number[])[0].toFixed(1)},${(p as number[])[1].toFixed(1)}`).join(' ');
  const resumo = series.map((s) => `${s.nome}: ${s.valores.map((v: number | null, i: number) => (v === null ? '' : `${s.textos?.[i] || curto(v)} (${rotulos[i]})`)).filter(Boolean).join(', ')}`);
  return (
    <figure className="a2ui-block a2ui-grafico a2ui-linhas a2ui-marcos">
      {b.titulo && <figcaption className="a2ui-title">{b.titulo}</figcaption>}
      <Legenda nomes={series.map((s, k) => `${s.nome}${series.length > 1 ? ` (eixo da ${k ? 'direita' : 'esquerda'})` : ''}`)} />
      <svg className="a2ui-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${b.titulo || 'Gráfico de linhas'}. ${resumo.join('. ')}`}>
        <g className="a2ui-grade">{escalas[0].marcas.map((m: number) => <g key={m}><line x1={L} x2={W - R} y1={y(0, m)} y2={y(0, m)} /><text x={L - 4} y={y(0, m) + 3.5} textAnchor="end">{curto(m)}</text></g>)}</g>
        {series.length > 1 && <g className="a2ui-grade a2ui-eixo-dir a2ui-s1">{escalas[1].marcas.map((m: number) => <text key={m} x={W - R + 4} y={y(1, m) + 3.5} textAnchor="start">{curto(m)}</text>)}</g>}
        <g className="a2ui-eixo-x">{rotulos.map((r, i) => <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? 'start' : i === rotulos.length - 1 ? 'end' : 'middle'}>{corta(r, 12)}</text>)}</g>
        {series.map((s, k) => (
          <g key={k} className={`a2ui-s${k % 4}`}>
            <path d={caminho(k, s.valores)} />
            {s.valores.map((v: number | null, i: number) => v !== null && (
              <g key={i}>
                <Marcador k={k} x={x(i)} y={y(k, v)} />
                <text className="a2ui-marco-valor" x={x(i)} y={y(k, v) - 8} textAnchor={i === 0 ? 'start' : i === rotulos.length - 1 ? 'end' : 'middle'}>{s.textos?.[i] || curto(v)}</text>
              </g>
            ))}
          </g>
        ))}
      </svg>
      <Dados legenda={b.titulo || 'Dados do gráfico'} cab={['Marco', ...series.map((s) => s.nome)]}
        linhas={rotulos.map((r, i) => [r, ...series.map((s) => (s.valores[i] === null ? '—' : s.textos?.[i] || curto(s.valores[i])))])} />
      <Fonte b={b} calculo="Números citados na matéria; marco sem número fica sem ponto" />
    </figure>
  );
}

export function Linhas({ b }: { b: Block }) {
  if (b.marcos) return <LinhasMarcos b={b} />;
  const rotulos: string[] = b.rotulos || [];
  const series: Block[] = b.series || [];
  const H = 180, L = 38, R = 10, T = 10, B = 26;
  const e = escala(series.flatMap((s) => s.valores));
  const x = (i: number) => L + (rotulos.length > 1 ? (i / (rotulos.length - 1)) * (W - L - R) : (W - L - R) / 2);
  const y = (v: number) => T + (1 - (v - e.min) / (e.max - e.min)) * (H - T - B);
  const passo = Math.ceil(rotulos.length / 6);
  const caminho = (vs: (number | null)[]) => vs.map((v, i) => (v === null ? '' : `${i && vs[i - 1] !== null ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`)).join(' ');
  // Área: um polígono por trecho contínuo (lacuna quebra a área também).
  const areas = (vs: (number | null)[]) => {
    const out: string[] = [];
    let ini = -1;
    vs.forEach((v, i) => {
      if (v !== null && ini < 0) ini = i;
      if ((v === null || i === vs.length - 1) && ini >= 0) {
        const fim = v === null ? i - 1 : i;
        const pts = vs.slice(ini, fim + 1).map((w, k) => `${x(ini + k).toFixed(1)},${y(w as number).toFixed(1)}`);
        out.push(`${x(ini).toFixed(1)},${y(Math.max(0, e.min))} ${pts.join(' ')} ${x(fim).toFixed(1)},${y(Math.max(0, e.min))}`);
        ini = -1;
      }
    });
    return out;
  };
  const resumo = series.map((s) => {
    const t = s.tendencia;
    return `${s.nome}: ${t ? `${DIRECAO[t.direcao] || ''}${t.variacao && t.direcao !== 'estavel' ? ` (${textoVariacao(t.variacao, b.unidade)} de ${rotulos[0]} a ${rotulos.at(-1)})` : ''}` : 'sem tendência'}`;
  });
  const lacunas = series.reduce((n, s) => n + s.valores.filter((v: number | null) => v === null).length, 0);
  return (
    <figure className={`a2ui-block a2ui-grafico a2ui-linhas${b.forma === 'area' ? ' a2ui-area' : ''}`}>
      {b.titulo && <figcaption className="a2ui-title">{b.titulo}</figcaption>}
      <ul className="a2ui-tendencia a2ui-resumo-series">{resumo.map((r, i) => <li key={i}>{r}</li>)}</ul>
      <Legenda nomes={series.map((s) => s.nome)} />
      <svg className="a2ui-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${b.titulo || 'Gráfico de linhas'}. ${resumo.join('. ')}`}>
        <g className="a2ui-grade">{e.marcas.map((m) => <g key={m}><line x1={L} x2={W - R} y1={y(m)} y2={y(m)} /><text x={L - 4} y={y(m) + 3.5} textAnchor="end">{curto(m)}</text></g>)}</g>
        <g className="a2ui-eixo-x">{rotulos.map((r, i) => (i % passo === 0 || i === rotulos.length - 1) && <text key={i} x={x(i)} y={H - 8} textAnchor="middle">{corta(r, 10)}</text>)}</g>
        {series.map((s, k) => (
          <g key={k} className={`a2ui-s${k % 4}`}>
            {b.forma === 'area' && areas(s.valores).map((p, j) => <polygon key={j} className="a2ui-area-fill" points={p} />)}
            <path d={caminho(s.valores)} />
            {s.valores.map((v: number | null, i: number) => v !== null && <Marcador key={i} k={k} x={x(i)} y={y(v)} />)}
          </g>
        ))}
      </svg>
      {lacunas > 0 && <p className="a2ui-nota-fonte">Linha interrompida: período sem dado na notícia.</p>}
      <Dados legenda={b.titulo || 'Dados do gráfico'} cab={['Período', ...series.map((s) => s.nome)]}
        linhas={rotulos.map((r, i) => [r, ...series.map((s) => (s.valores[i] === null ? 'sem dado' : comUnidade(s.valores[i], b.unidade)))])} />
      <Fonte b={b} calculo="Valores citados na notícia; tendência calculada pelo PopCrash" />
    </figure>
  );
}

// ---------- Radar ----------
// Também usado pelo bloco Notas (dimensões de um avaliador), sem rótulos, como reforço visual.
export function RadarSvg({ eixos, series, max, rotulos = true, className = 'a2ui-svg a2ui-radar-svg', label }: { eixos: string[]; series: number[][]; max: number; rotulos?: boolean; className?: string; label?: string }) {
  const n = eixos.length;
  const S = rotulos ? 300 : 100, c = S / 2, raio = rotulos ? 92 : 40;
  const ang = (i: number) => (Math.PI * 2 * i) / n - Math.PI / 2;
  const pt = (i: number, f: number) => `${(c + Math.cos(ang(i)) * raio * f).toFixed(1)},${(c + Math.sin(ang(i)) * raio * f).toFixed(1)}`;
  const props: React.SVGProps<SVGSVGElement> = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true, focusable: false };
  return (
    <svg className={className} viewBox={`0 0 ${S} ${S}`} {...props}>
      {[0.25, 0.5, 0.75, 1].map((f) => <polygon key={f} className="a2ui-radar-grade" points={eixos.map((_, i) => pt(i, f)).join(' ')} />)}
      {rotulos && eixos.map((_, i) => <line key={i} className="a2ui-radar-grade" x1={c} y1={c} x2={pt(i, 1).split(',')[0]} y2={pt(i, 1).split(',')[1]} />)}
      {series.map((vs, k) => (
        <g key={k} className={rotulos ? `a2ui-s${k % 4}` : undefined}>
          <polygon className="a2ui-radar-area" points={vs.map((v, i) => pt(i, Math.min(1, v / max))).join(' ')} />
          {rotulos && vs.map((v, i) => { const [px, py] = pt(i, Math.min(1, v / max)).split(',').map(Number); return <Marcador key={i} k={k} x={px} y={py} r={3} />; })}
        </g>
      ))}
      {rotulos && eixos.map((e, i) => {
        const cx = Math.cos(ang(i)), cy = Math.sin(ang(i));
        return <text key={i} className="a2ui-radar-rotulo" x={c + cx * (raio + 12)} y={c + cy * (raio + 12) + 4} textAnchor={Math.abs(cx) < 0.3 ? 'middle' : cx > 0 ? 'start' : 'end'}>{corta(e, 16)}</text>;
      })}
    </svg>
  );
}
export function Radar({ b }: { b: Block }) {
  const series: Block[] = b.series || [];
  const resumo = series.map((s) => `${s.nome}: ${b.eixos.map((e: string, i: number) => `${e} ${fmt(s.valores[i])}`).join(', ')}`).join('. ');
  return (
    <figure className="a2ui-block a2ui-grafico a2ui-radar-bloco">
      {b.titulo && <figcaption className="a2ui-title">{b.titulo}</figcaption>}
      <Legenda nomes={series.map((s) => s.nome)} />
      <RadarSvg eixos={b.eixos} series={series.map((s) => s.valores)} max={b.escala} label={`${b.titulo || 'Radar'}, escala de 0 a ${b.escala}. ${resumo}`} />
      <Dados legenda={b.titulo || 'Dados do radar'} cab={['Critério', ...series.map((s) => s.nome)]}
        linhas={b.eixos.map((e: string, i: number) => [e, ...series.map((s) => fmt(s.valores[i]))])} />
      <Fonte b={b} calculo={`Escala de 0 a ${b.escala}${b.escalaInferida ? ' (definida pelo maior valor citado)' : ''}; valores citados na notícia`} />
    </figure>
  );
}

// ---------- Mapa de calor ----------
// A própria tabela é o gráfico: o valor escrito em cada célula e a intensidade como reforço (5 níveis).
export function MapaCalor({ b }: { b: Block }) {
  const calor: (number | null)[][] = b.calor || [];
  return (
    <figure className="a2ui-block a2ui-grafico a2ui-calor">
      {b.titulo && <figcaption className="a2ui-title">{b.titulo}</figcaption>}
      <div className="a2ui-dados-wrap" tabIndex={0} role="region" aria-label={`${b.titulo || 'Mapa de calor'} (rolável)`}>
        <table>
          <thead><tr><td /> {b.colunas.map((c: string, j: number) => <th key={j} scope="col">{c}</th>)}</tr></thead>
          <tbody>
            {b.linhas.map((l: string, i: number) => (
              <tr key={i}>
                <th scope="row">{l}</th>
                {b.colunas.map((_: string, j: number) => {
                  const v = b.valores[i]?.[j];
                  return v === null || v === undefined
                    ? <td key={j} className="a2ui-calor-vazio"><span aria-hidden="true">—</span><span className="sr-only">sem dado</span></td>
                    : <td key={j} className={`a2ui-calor-n${calor[i]?.[j] ?? 0}`}>{comUnidade(v, b.unidade === '%' ? '%' : '')}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="a2ui-calor-escala" aria-hidden="true"><span>{comUnidade(b.min, b.unidade)}</span>{[0, 1, 2, 3, 4].map((n) => <i key={n} className={`a2ui-calor-n${n}`} />)}<span>{comUnidade(b.max, b.unidade)}</span></p>
      <Fonte b={b} calculo={`Cor mais forte = valor maior (de ${comUnidade(b.min, b.unidade)} a ${comUnidade(b.max, b.unidade)}); — = sem dado na notícia`} />
    </figure>
  );
}

// ---------- Treemap ----------
export function Treemap({ b }: { b: Block }) {
  const itens: Block[] = b.itens || [];
  const total = b.total ?? itens.reduce((n, i) => n + i.valor, 0);
  const pct = (v: number) => fmt((v / total) * 100);
  const H = 200;
  const rects = treemap(itens as { valor: number }[], W, H);
  return (
    <figure className="a2ui-block a2ui-grafico a2ui-treemap">
      {b.titulo && <figcaption className="a2ui-title">{b.titulo}</figcaption>}
      <p className="a2ui-tendencia">{b.total ? `Total citado: ${comUnidade(b.total, b.unidade)}` : `Soma das partes citadas: ${comUnidade(total, b.unidade)}`}</p>
      <svg className="a2ui-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${b.titulo || 'Divisão do total'}. ${itens.map((i) => `${i.rotulo}: ${pct(i.valor)}%`).join(', ')}`}>
        {rects.map((r) => {
          const i = itens[r.i];
          const cabe = r.w > 54 && r.h > 30;
          return (
            <g key={r.i} className={`a2ui-tm a2ui-pilha-${r.i % 6}${i.calculado ? ' a2ui-pilha-resto' : ''}`}>
              <rect x={r.x + 1} y={r.y + 1} width={Math.max(0, r.w - 2)} height={Math.max(0, r.h - 2)} />
              {cabe && <text x={r.x + 6} y={r.y + 16}>{corta(i.rotulo, Math.floor(r.w / 7))}</text>}
              {cabe && <text x={r.x + 6} y={r.y + 30} className="a2ui-tm-pct">{pct(i.valor)}%</text>}
            </g>
          );
        })}
      </svg>
      <ul className="a2ui-pilha-lista">
        {itens.map((i, k) => (
          <li key={k}><span className={`a2ui-pilha-cor a2ui-pilha-${k % 6}${i.calculado ? ' a2ui-pilha-resto' : ''}`} aria-hidden="true" />{i.rotulo}: <strong>{comUnidade(i.valor, b.unidade)}</strong> ({pct(i.valor)}%){i.calculado ? ' (calculado: o que a notícia não detalha)' : ''}</li>
        ))}
      </ul>
      <Fonte b={b} calculo="Valores citados na notícia; percentuais calculados pelo PopCrash" />
    </figure>
  );
}

// ---------- Dispersão ----------
const FORCA: Record<string, string> = { forte: 'forte', moderada: 'moderada', fraca: 'fraca' };
export function Dispersao({ b }: { b: Block }) {
  const pontos: Block[] = b.pontos || [];
  const H = 230, L = 40, R = 12, T = 12, B = 34;
  const ex = escala(pontos.map((p) => p.x)), ey = escala(pontos.map((p) => p.y));
  const x = (v: number) => L + ((v - ex.min) / (ex.max - ex.min)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - ey.min) / (ey.max - ey.min)) * (H - T - B);
  const r = b.correlacao;
  const eixo = (e: Block) => `${e.rotulo}${e.unidade ? ` (${e.unidade})` : ''}`;
  const rTxt = r ? r.r.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
  const frase = r
    ? r.forca === 'fraca' ? `Sem relação clara entre ${b.x.rotulo} e ${b.y.rotulo} nos ${pontos.length} itens citados (correlação ${rTxt}).`
      : `Nos ${pontos.length} itens citados, ${b.x.rotulo} maior tende a vir com ${b.y.rotulo} ${r.sentido === 'positiva' ? 'maior' : 'menor'} (correlação ${FORCA[r.forca]}: ${rTxt}).`
    : '';
  // Rótulo de ponto só quando não colide com um já escrito (o nome de todos está na tabela).
  const escritos: { x: number; y: number }[] = [];
  const rotular = (px: number, py: number) => {
    if (pontos.length > 8 || escritos.some((e) => Math.abs(e.y - py) < 11 && Math.abs(e.x - px) < 70)) return false;
    escritos.push({ x: px, y: py });
    return true;
  };
  return (
    <figure className="a2ui-block a2ui-grafico a2ui-dispersao">
      {b.titulo && <figcaption className="a2ui-title">{b.titulo}</figcaption>}
      {frase && <p className="a2ui-tendencia">{frase}</p>}
      <svg className="a2ui-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${b.titulo || 'Dispersão'}: ${eixo(b.x)} no eixo horizontal, ${eixo(b.y)} no vertical. ${frase}`}>
        <g className="a2ui-grade">
          {ey.marcas.map((m) => <g key={`y${m}`}><line x1={L} x2={W - R} y1={y(m)} y2={y(m)} /><text x={L - 4} y={y(m) + 3.5} textAnchor="end">{curto(m)}</text></g>)}
          {ex.marcas.map((m) => <text key={`x${m}`} x={x(m)} y={H - 20} textAnchor="middle">{curto(m)}</text>)}
        </g>
        <text className="a2ui-eixo-titulo" x={(L + W - R) / 2} y={H - 4} textAnchor="middle">{corta(eixo(b.x), 40)}</text>
        <text className="a2ui-eixo-titulo" x={10} y={(T + H - B) / 2} textAnchor="middle" transform={`rotate(-90 10 ${(T + H - B) / 2})`}>{corta(eixo(b.y), 30)}</text>
        <g className="a2ui-s0">
          {pontos.map((p, k) => <g key={k}><Marcador k={0} x={x(p.x)} y={y(p.y)} r={4} />{rotular(x(p.x), y(p.y)) && <text className="a2ui-ponto-rotulo" x={x(p.x) + (x(p.x) > W - 90 ? -7 : 7)} y={y(p.y) - 6} textAnchor={x(p.x) > W - 90 ? 'end' : 'start'}>{corta(p.rotulo, 14)}</text>}</g>)}
        </g>
      </svg>
      <Dados legenda={b.titulo || 'Dados da dispersão'} cab={['Item', eixo(b.x), eixo(b.y)]} linhas={pontos.map((p) => [p.rotulo, fmt(p.x), fmt(p.y)])} />
      <Fonte b={b} calculo={r ? 'Valores citados na notícia; correlação calculada pelo PopCrash (correlação não indica causa)' : 'Valores citados na notícia'} />
    </figure>
  );
}

// ---------- Cascata ----------
// Linhas horizontais (legíveis no celular): barra do total, passos flutuando do acumulado anterior ao novo, total final.
export function Cascata({ b }: { b: Block }) {
  const passos: Block[] = b.passos || [];
  let acc = b.inicio.valor;
  const linhas = [
    { rotulo: b.inicio.rotulo, de: 0, ate: acc, tipo: 'total', texto: comUnidade(acc, b.unidade) },
    ...passos.map((p) => { const de = acc; acc += p.valor; return { rotulo: p.rotulo, de, ate: acc, tipo: p.valor >= 0 ? 'alta' : 'queda', texto: `${p.valor >= 0 ? '+' : '−'}${comUnidade(Math.abs(p.valor), b.unidade)}` }; }),
    { rotulo: b.fim.rotulo, de: 0, ate: b.fim.valor, tipo: 'total', texto: comUnidade(b.fim.valor, b.unidade) },
  ];
  const e = escala(linhas.flatMap((l) => [l.de, l.ate]));
  const pos = (v: number) => ((v - e.min) / (e.max - e.min)) * 100;
  return (
    <figure className="a2ui-block a2ui-grafico a2ui-cascata">
      {b.titulo && <figcaption className="a2ui-title">{b.titulo}</figcaption>}
      <ol>
        {linhas.map((l, k) => (
          <li key={k} className={`a2ui-cascata-${l.tipo}`}>
            <span className="a2ui-bar-label">{l.rotulo}</span>
            <span className="a2ui-bar-track" aria-hidden="true"><span className="a2ui-bar" style={{ left: `${Math.min(pos(l.de), pos(l.ate))}%`, width: `${Math.max(1, Math.abs(pos(l.ate) - pos(l.de)))}%` }} /></span>
            <strong>{l.tipo === 'alta' ? <span aria-hidden="true">▲ </span> : l.tipo === 'queda' ? <span aria-hidden="true">▼ </span> : null}{l.tipo === 'alta' ? <span className="sr-only">soma </span> : l.tipo === 'queda' ? <span className="sr-only">subtrai </span> : null}{l.texto}</strong>
          </li>
        ))}
      </ol>
      <Fonte b={b} calculo={b.fim.citado ? 'Valores citados na notícia; a conta do PopCrash confere com o resultado citado' : 'Valores citados na notícia; resultado calculado pelo PopCrash'} />
    </figure>
  );
}

// ---------- Histograma ----------
const faixaCurta = (r: string) => {
  const f = faixaNum(r);
  if (!f) return r;
  if (f.de === -Infinity) return `≤${fmt(f.ate)}`;
  if (f.ate === Infinity) return `${fmt(f.de)}+`;
  return f.de === f.ate ? fmt(f.de) : `${fmt(f.de)}–${fmt(f.ate)}`;
};
export function Histograma({ b }: { b: Block }) {
  const faixas: Block[] = b.faixas || [];
  const H = 180, L = 36, R = 8, T = 18, B = 26;
  const e = escala(faixas.map((f) => f.valor));
  const larg = (W - L - R) / faixas.length;
  const y = (v: number) => T + (1 - v / e.max) * (H - T - B);
  const pct = b.unidade === '%';
  const moda = faixas[b.moda];
  const med = faixas[b.mediana];
  const resumo = `Faixa mais comum: ${moda?.rotulo} (${comUnidade(moda?.valor, b.unidade)}). Metade fica até a faixa ${med?.rotulo}.`;
  return (
    <figure className="a2ui-block a2ui-grafico a2ui-histograma">
      {b.titulo && <figcaption className="a2ui-title">{b.titulo}</figcaption>}
      <p className="a2ui-tendencia">{resumo}{!pct && b.total ? ` Total: ${comUnidade(b.total, b.unidade)}.` : ''}</p>
      <svg className="a2ui-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${b.titulo || 'Histograma'}${b.base ? `, ${b.base}` : ''}. ${faixas.map((f) => `${f.rotulo}: ${comUnidade(f.valor, b.unidade)}`).join(', ')}. ${resumo}`}>
        <g className="a2ui-grade">{e.marcas.map((m) => <g key={m}><line x1={L} x2={W - R} y1={y(m)} y2={y(m)} /><text x={L - 4} y={y(m) + 3.5} textAnchor="end">{curto(m)}{pct ? '%' : ''}</text></g>)}</g>
        {faixas.map((f, k) => (
          <g key={k} className={k === b.moda ? 'a2ui-hist a2ui-hist-moda' : 'a2ui-hist'}>
            <rect x={L + k * larg + 0.5} y={y(f.valor)} width={larg - 1} height={Math.max(0, H - B - y(f.valor))} />
            {faixas.length <= 8 && <text x={L + k * larg + larg / 2} y={y(f.valor) - 4} textAnchor="middle">{curto(f.valor)}{pct ? '%' : ''}</text>}
            <text className="a2ui-eixo-x" x={L + k * larg + larg / 2} y={H - 9} textAnchor="middle">{faixaCurta(f.rotulo)}</text>
          </g>
        ))}
      </svg>
      <Dados legenda={b.titulo || 'Distribuição'} cab={['Faixa', pct ? 'Percentual' : b.unidade || 'Valor']} linhas={faixas.map((f) => [f.rotulo, comUnidade(f.valor, b.unidade)])} />
      <Fonte b={b} calculo={`${b.base ? `Base: ${b.base}. ` : ''}Valores citados na notícia; ordem das faixas, moda e mediana calculadas pelo PopCrash`} />
    </figure>
  );
}

// ---------- Fluxos (Sankey, #207) ----------
// Colunas por nível (calculado na geração); altura do nó = maior entre o que entra e o que sai; faixa com largura
// proporcional ao valor. Nó intermediário com entrada diferente da saída: a diferença é dita em texto, não completada.
export function Fluxos({ b }: { b: Block }) {
  const fluxos: Block[] = b.fluxos || [];
  const niveis: Block[] = b.niveis || [];
  const H = 220, T = 8, N = 12, G = 10;
  const cols = Math.max(...niveis.map((n) => n.nivel)) + 1;
  const soma = (f: (x: Block) => boolean) => fluxos.filter(f).reduce((s, x) => s + x.valor, 0);
  const peso = (nome: string) => Math.max(soma((f) => f.de === nome), soma((f) => f.para === nome));
  const porCol = Array.from({ length: cols }, (_, c) => niveis.filter((n) => n.nivel === c));
  const k = Math.min(...porCol.map((ns) => (H - T * 2 - G * (ns.length - 1)) / Math.max(1, ns.reduce((s, n) => s + peso(n.nome), 0))));
  const xCol = (c: number) => (cols > 1 ? 4 + (c / (cols - 1)) * (W - 8 - N) : W / 2);
  const pos = new Map<string, { x: number; y: number; h: number; saida: number; entrada: number }>();
  porCol.forEach((ns, c) => { let y = T; ns.forEach((n) => { const h = Math.max(2, peso(n.nome) * k); pos.set(n.nome, { x: xCol(c), y, h, saida: y, entrada: y }); y += h + G; }); });
  const bandas = fluxos.map((f) => {
    const a = pos.get(f.de)!, z = pos.get(f.para)!;
    const w = f.valor * k;
    const y0 = a.saida + w / 2, y1 = z.entrada + w / 2;
    a.saida += w; z.entrada += w;
    const x0 = a.x + N, x1 = z.x, xm = (x0 + x1) / 2;
    return { f, w, d: `M${x0.toFixed(1)},${y0.toFixed(1)} C${xm.toFixed(1)},${y0.toFixed(1)} ${xm.toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}` };
  });
  const desbalanco = niveis.filter((n) => { const e = soma((f) => f.para === n.nome), s = soma((f) => f.de === n.nome); return e > 0 && s > 0 && Math.abs(e - s) > 0.005 * Math.max(e, s); });
  return (
    <figure className="a2ui-block a2ui-grafico a2ui-fluxos">
      {b.titulo && <figcaption className="a2ui-title">{b.titulo}</figcaption>}
      <svg className="a2ui-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${b.titulo || 'Fluxos'}. ${fluxos.map((f) => `${f.de} para ${f.para}: ${comUnidade(f.valor, b.unidade)}`).join('; ')}`}>
        {bandas.map((x, i) => <path key={i} className={`a2ui-fluxo a2ui-pilha-${niveis.findIndex((n) => n.nome === x.f.de) % 6}`} d={x.d} strokeWidth={Math.max(1, x.w)} />)}
        {niveis.map((n, i) => {
          const p = pos.get(n.nome)!;
          const fim = p.x > W / 2;
          return (
            <g key={i} className="a2ui-fluxo-no">
              <rect x={p.x} y={p.y} width={N} height={p.h} />
              <text x={fim ? p.x - 4 : p.x + N + 4} y={p.y + Math.min(p.h / 2, 30) + 3.5} textAnchor={fim ? 'end' : 'start'}>{corta(n.nome, 18)}</text>
            </g>
          );
        })}
      </svg>
      {desbalanco.length > 0 && <p className="a2ui-nota-fonte">A notícia não detalha todos os fluxos de: {desbalanco.map((n) => n.nome).join(', ')} (entrada e saída citadas são diferentes).</p>}
      <Dados legenda={b.titulo || 'Fluxos'} cab={['De', 'Para', b.unidade || 'Valor']} linhas={fluxos.map((f) => [f.de, f.para, comUnidade(f.valor, b.unidade)])} />
      <Fonte b={b} calculo="Valores citados na notícia; desenho calculado pelo PopCrash" />
    </figure>
  );
}
