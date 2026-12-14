// Pontuação Visual First / A2UI de uma matéria (sem IA), usada pelo corpus anotado e pelas matérias reais (#54).
// Necessidade visual ("elegível") vem da anotação do corpus ou, nas matérias reais, de regras sobre o texto:
//   numeros  -> 3+ números no texto: espera Numeros, Barras ou Tabela
//   trailer  -> notícia de trailer/teaser: espera Trailer
//   multi    -> título cita 2-3 nomes: espera Comparacao, Tabela, Barras ou Destaques
//   aovivo   -> cobertura ao vivo no título/resumo (#206): espera AoVivo
//   spoiler  -> final/desfecho/spoiler no título ou resumo (#206): espera Spoiler
//   explicar -> "entenda", "o que é", termos no título ou resumo (#206): espera Glossario ou Perspectivas
//   historia -> 5+ anos diferentes no texto (retrospectiva, #206): espera Cronologia ou Calendario
//   competicao -> título fala de fase de torneio ou draft (#204): espera Chaveamento ou Draft
//   relacoes -> título fala de quem é quem, hierarquia ou árvore (#204): espera Diagrama ou Personagens
//   escolha  -> (anotação, #205) edições/planos/versões para o leitor escolher: espera Decisao, Comparacao ou Tabela
//   preparo  -> (anotação, #205) o que fazer/levar/instalar antes: espera Checklist ou Guia
//   colecao  -> (anotação, #205) itens que o fã coleciona: espera Objetos (coleção) ou TierList
//   lugares  -> (#208) turnê, sedes, locações ou cidades de um evento: espera Mapa
import { buildSurface, surfaceBlocks, leaves } from '../a2ui.mjs';
import { isTrailerNews } from '../trailer.mjs';
import { isMultiSubject, numberInText, blockNumbers } from './visual.mjs';

export const EXPECTED = {
  // #203: blocos técnicos com números citados (e o Simulador, que calcula a partir deles) também atendem.
  numeros: ['Numeros', 'Barras', 'Tabela', 'Simulador', 'Formula', 'Telas', 'Memoria', 'Gamut', 'Especificacoes'],
  trailer: ['Trailer'],
  multi: ['Comparacao', 'Tabela', 'Barras', 'Destaques', 'Telas'],
  aovivo: ['AoVivo'],
  historia: ['Cronologia', 'Calendario'],
  spoiler: ['Spoiler'],
  explicar: ['Glossario', 'Perspectivas'],
  competicao: ['Chaveamento', 'Draft'],
  relacoes: ['Diagrama', 'Personagens'],
  escolha: ['Decisao', 'Comparacao', 'Tabela'],
  preparo: ['Checklist', 'Guia'],
  colecao: ['Objetos', 'TierList'],
  lugares: ['Mapa'],
};
const SPOILER = /\bspoiler|desfecho|reviravolta|\bfinal d[aeo] (\d+ª )?(temporada|série|filme|jogo|história|saga|livro)/i;
const EXPLICAR = /\bentenda\b|o que (é|são)\b|\btermos\b|glossário/i;
const AO_VIVO = /\bao vivo\b|minuto a minuto|tempo real/i;
const anos = (html) => new Set(plain(html).match(/\b(19[5-9]\d|20[0-4]\d)\b/g) || []).size;
// "trailer final" e "temporada final" não são competição: final só como fase ("a final", "grande final", começo do título).
const COMPETICAO = /\b(semifinal|semifinais|quartas de final|oitavas de final|playoffs?|chaveamento|mata-mata|draft)\b|\b(a|na|da|grande) final\b|^final\b/i;
const RELACOES = /quem é quem|árvore de (talentos|habilidades)|hierarquia|organograma|alianças|rivalidades/i;

const norm205 = (s = '') => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const plain = (html = '') => String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const numbersIn = (text) => new Set((plain(text).match(/\d+(?:[.,]\d+)?/g) || []).filter((n) => n.replace(/\D/g, '').length >= 1));

export function detectNeeds({ title = '', excerpt = '', html = '' }) {
  const needs = [];
  // Ano (1950-2049) é data, não dado para gráfico: numa retrospectiva os anos pedem Cronologia, não Numeros (#206).
  if ([...numbersIn(html)].filter((n) => !/^(19[5-9]\d|20[0-4]\d)$/.test(n)).length >= 3) needs.push('numeros');
  if (isTrailerNews(`${title} ${excerpt}`)) needs.push('trailer');
  if (isMultiSubject(title)) needs.push('multi');
  if (AO_VIVO.test(`${title} ${excerpt}`)) needs.push('aovivo');
  if (anos(html) >= 5) needs.push('historia');
  if (SPOILER.test(`${title} ${excerpt}`)) needs.push('spoiler');
  if (EXPLICAR.test(`${title} ${excerpt}`)) needs.push('explicar');
  if (COMPETICAO.test(title)) needs.push('competicao');
  if (RELACOES.test(title)) needs.push('relacoes');
  // #205: escolha, preparo e coleção pelo título e resumo (o leitor decide, se prepara ou coleciona).
  const chamada = norm205(`${title} ${excerpt}`);
  if (/\b(\d|duas|tres|quatro|cinco) (edicoes|planos|versoes)\b|qual (edicao|plano|versao)/.test(chamada)) needs.push('escolha');
  if (/\bexige\b|antes de (jogar|entrar|instalar|baixar|assistir)|como se preparar|checklist/.test(chamada)) needs.push('preparo');
  if (/amiibo|colecionaveis|para colecionar|funko|\bfigures?\b/.test(chamada)) needs.push('colecao');
  if (/\bturne\b|cidades (sede|da turne)|\bsedes\b|locacoes|onde (foi|sera) (filmad|gravad)|world tour/.test(chamada)) needs.push('lugares');
  return needs;
}

// Itens repetidos dentro dos blocos ou frase do texto copiada inteira num bloco (o bloco não acrescenta nada).
export function duplicated(blocks, html) {
  const texts = blocks.flatMap((b) => [...(b.itens || []).map((i) => (typeof i === 'string' ? i : `${i.rotulo || ''} ${i.valor || ''}`)),
    ...(b.esquerda?.itens || []), ...(b.direita?.itens || [])]).map((t) => t.trim().toLowerCase()).filter(Boolean);
  if (new Set(texts).size < texts.length) return true;
  const body = plain(html).toLowerCase();
  return texts.some((t) => t.length > 60 && body.includes(t));
}

// item: { niche, title, excerpt, html, blocks, cover_url?, needs? (anotação) }
export function scoreItem(item) {
  const needs = item.needs ?? detectNeeds(item);
  const visual = (item.blocks || []).filter((b) => b.component !== 'Trailer' || needs.includes('trailer'));
  // Folhas contam (Chaveamento dentro de Abas cobre a necessidade de competição).
  const kinds = new Set([...(item.blocks || []), ...leaves(item.blocks || [])].map((b) => b.component));
  const eligible = needs.length > 0;
  const nums = blockNumbers(item.blocks || []);
  return {
    niche: item.niche || '?',
    eligible,
    covered: eligible && visual.length > 0,
    correct: eligible && needs.every((n) => EXPECTED[n].some((c) => kinds.has(c))),
    unnecessary: !eligible && (item.blocks || []).length > 0,
    valid: validCount(item.blocks || []) === (item.blocks || []).length,
    duplicated: duplicated(item.blocks || [], item.html),
    unsupported: nums.filter((n) => !numberInText(n, item.html)).length,
    fallback: String(item.cover_url || '').includes('/fallback/'),
  };
}

// Quantos blocos sobrevivem à validação do catálogo (estrutura e props); bloco a mais ou repetido conta como inválido.
function validCount(blocks) {
  return blocks.length ? surfaceBlocks(buildSurface(blocks, '')).length : 0;
}

const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);

// Métricas com denominadores, no total e por nicho.
export function aggregate(scores) {
  const calc = (rows) => {
    const el = rows.filter((r) => r.eligible);
    const ne = rows.filter((r) => !r.eligible);
    const withBlocks = rows.filter((r) => r.covered || r.unnecessary);
    return {
      materias: rows.length,
      elegiveis: el.length,
      acerto_elegiveis: { ok: el.filter((r) => r.correct).length, de: el.length, pct: pct(el.filter((r) => r.correct).length, el.length) },
      cobertura_elegiveis: { ok: el.filter((r) => r.covered).length, de: el.length, pct: pct(el.filter((r) => r.covered).length, el.length) },
      visual_desnecessario: { ok: ne.filter((r) => r.unnecessary).length, de: ne.length, pct: pct(ne.filter((r) => r.unnecessary).length, ne.length) },
      validade: { ok: rows.filter((r) => r.valid).length, de: rows.length, pct: pct(rows.filter((r) => r.valid).length, rows.length) },
      duplicacao: { ok: withBlocks.filter((r) => r.duplicated).length, de: withBlocks.length },
      fatos_sem_evidencia: rows.reduce((s, r) => s + r.unsupported, 0),
      capa_fallback: { ok: rows.filter((r) => r.fallback).length, de: rows.length, pct: pct(rows.filter((r) => r.fallback).length, rows.length) },
    };
  };
  const niches = [...new Set(scores.map((s) => s.niche))];
  return { total: calc(scores), por_nicho: Object.fromEntries(niches.map((n) => [n, calc(scores.filter((s) => s.niche === n))])) };
}

// Metas da issue #54: ≥95% de acerto em elegíveis, 100% de validade, zero fatos inventados e zero duplicações.
export const TARGETS = { acerto_elegiveis: 95, validade: 100, fatos_sem_evidencia: 0, duplicacao: 0 };
export function checkTargets(total) {
  return {
    acerto_elegiveis: (total.acerto_elegiveis.pct ?? 100) >= TARGETS.acerto_elegiveis,
    validade: (total.validade.pct ?? 100) >= TARGETS.validade,
    fatos_sem_evidencia: total.fatos_sem_evidencia === TARGETS.fatos_sem_evidencia,
    duplicacao: total.duplicacao.ok === TARGETS.duplicacao,
  };
}

// Regressão contra a linha de base: nenhuma métrica "boa" pode cair mais de `tol` pontos e nenhuma "ruim" subir.
export function regressions(total, baseline, tol = 2) {
  if (!baseline) return [];
  const out = [];
  for (const k of ['acerto_elegiveis', 'cobertura_elegiveis', 'validade']) {
    if (baseline[k]?.pct != null && total[k]?.pct != null && total[k].pct < baseline[k].pct - tol) out.push(`${k} ${baseline[k].pct}% -> ${total[k].pct}%`);
  }
  for (const k of ['visual_desnecessario', 'capa_fallback']) {
    if (baseline[k]?.pct != null && total[k]?.pct != null && total[k].pct > baseline[k].pct + tol) out.push(`${k} ${baseline[k].pct}% -> ${total[k].pct}%`);
  }
  if (total.fatos_sem_evidencia > (baseline.fatos_sem_evidencia ?? 0)) out.push(`fatos_sem_evidencia ${baseline.fatos_sem_evidencia} -> ${total.fatos_sem_evidencia}`);
  return out;
}
