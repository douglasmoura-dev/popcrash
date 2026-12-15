// #273: reprocessamento do acervo com A2UI, idempotente e reversível. Puro (sem banco nem rede):
// - versão do motor: matéria já refeita nesta versão fica de fora (rodar de novo não refaz nem gasta IA);
// - cópia de rollback: antes de trocar a superfície, a anterior vai para <!--a2ui-ant:{v,em,ant}--> (uma por matéria;
//   refazer de novo na mesma versão mantém a cópia de antes da versão);
// - elegibilidade e prioridade: publicadas com fonte https e texto de verdade; primeiro as sem bloco e as com mais números.
// O texto da matéria e a URL nunca mudam: só o marcador da superfície (e a cópia).
import { readBackup, withBackup, surfaceMark, fromMark, stripSurface, splitContent, leaves } from './a2ui.mjs';

// Sobe quando o motor muda o bastante para valer refazer o acervo (épico #264, 15/12).
export const MOTOR_VERSAO = '2026-12-15.6';

const NUMERO = /\d+(?:[.,]\d+)?\s*(?:%|milh|bilh|mil\b|pontos|dias|anos|horas|GB|TB|fps)|(?:R\$|US\$|€)\s?\d/gi;
const textoDe = (content) => stripSurface(content).replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

/** Matéria refeita nesta versão do motor (pular, salvo forçar). */
export const jaRefeita = (content, versao = MOTOR_VERSAO) => readBackup(content)?.v === versao;

/** Elegível: publicada, fonte https e pelo menos 2 parágrafos de texto. */
export function elegivel(row) {
  if (String(row.status) !== 'published') return false;
  if (!/^https:\/\//.test(String(row.source_url || ''))) return false;
  return (String(stripSurface(row.content)).match(/<p[\s>]/g) || []).length >= 2;
}

/** Potencial visual: sem bloco pesa mais; números no texto e parágrafos somam; blocos já gravados diminuem. */
export function prioridade(row) {
  const blocos = leaves(splitContent(row.content).blocks).length;
  const numeros = (textoDe(row.content).match(NUMERO) || []).length;
  const paragrafos = (String(stripSurface(row.content)).match(/<p[\s>]/g) || []).length;
  return (blocos ? 0 : 100) + Math.min(numeros, 20) * 3 + Math.min(paragrafos, 10) - blocos * 5;
}

/** Fila: elegíveis, fora as já refeitas nesta versão (salvo forcar), em ordem de prioridade. */
export function fila(rows, { versao = MOTOR_VERSAO, forcar = false, max = Infinity } = {}) {
  return rows
    .filter((r) => elegivel(r) && (forcar || !jaRefeita(r.content, versao)))
    .map((r) => ({ id: r.id, prioridade: prioridade(r) }))
    .sort((a, b) => b.prioridade - a.prioridade || Number(b.id) - Number(a.id))
    .slice(0, max);
}

/**
 * Conteúdo novo com a cópia de rollback. `novo` é o content com a superfície nova (withSurface); `antigo`, o gravado.
 * Refazer de novo na mesma versão mantém a cópia original (o rollback volta para antes da versão, não para a rodada).
 */
export function comRollback(antigo, novo, { versao = MOTOR_VERSAO, agora = new Date() } = {}) {
  const prev = readBackup(antigo);
  const mesma = prev?.v === versao;
  const ant = mesma ? prev.ant : surfaceMark(antigo);
  // O motor pode tirar do texto o que virou bloco (ex.: requisitos em lista): aí o texto anterior vai junto.
  const corpo = mesma && prev.corpo !== undefined ? prev.corpo : stripSurface(antigo);
  return withBackup(novo, { v: versao, em: agora.toISOString(), ant: ant ?? null, ...(corpo !== stripSurface(novo) ? { corpo } : {}) });
}

/** Volta à superfície anterior ao reprocessamento (ou sem blocos, se não havia). null = nada para desfazer. */
export function rollback(content) {
  const b = readBackup(content);
  if (!b) return null;
  return `${fromMark(b.ant)}${typeof b.corpo === 'string' ? b.corpo : stripSurface(content)}`;
}

/** Componentes antes -> depois, para o log do dry-run e do relatório. */
export const resumoBlocos = (content) => leaves(splitContent(content).blocks).map((b) => b.component);
