// Datas das matérias (#76): só data completa escrita na fonte vira data de calendário/contagem.
// A data ISO é calculada pelo código a partir do texto (nunca vem pronta da IA).

const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const norm = (s = '') => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

const iso = (y, m, d) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
    ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null;
};

// "17 de dezembro de 2026", "1º de março de 2027", "17/12/2026". Sem ano ou só mês/ano: null (não dá para contar).
export function parseDataBr(text) {
  const t = norm(text).replace(/º|°/g, '');
  const ext = t.match(/^(\d{1,2}) de ([a-z]+) de (\d{4})$/);
  if (ext && MESES.includes(ext[2])) return iso(Number(ext[3]), MESES.indexOf(ext[2]) + 1, Number(ext[1]));
  const num = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return num ? iso(Number(num[3]), Number(num[2]), Number(num[1])) : null;
}

// Fuso explícito: nome que a fonte usa junto do horário.
export const FUSOS = /^(horario de brasilia|brasilia|brt|utc|gmt|et|pt|pst|pdt|est|edt|cet|jst)$/;
export const fusoOk = (f) => FUSOS.test(norm(f));

// Dias inteiros entre hoje (UTC) e a data ISO; negativo = já passou.
export function daysUntil(isoDate, now = new Date()) {
  const [y, m, d] = String(isoDate).split('-').map(Number);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((Date.UTC(y, m - 1, d) - today) / 86_400_000);
}

// Data ISO -> "17/12/2026" (sem depender do fuso do servidor).
export const dataCurta = (isoDate) => String(isoDate).split('-').reverse().join('/');

// ---- #206: agenda, fuso do leitor e tempo relativo (só no navegador; nada disso roda no servidor por visita) ----

// Deslocamento em horas dos fusos sem ambiguidade de horário de verão. "ET", "PT" e "CET" ficam de fora: sem saber
// se é horário de verão, a conversão poderia errar uma hora (nesses casos o site mostra só o horário da fonte).
const OFFSET = { 'horario de brasilia': -3, brasilia: -3, brt: -3, utc: 0, gmt: 0, jst: 9, pst: -8, pdt: -7, est: -5, edt: -4 };
const horaMin = (h) => { const m = norm(h).match(/^([01]?\d|2[0-3])(?:h|:)([0-5]\d)?(?:min)?$/); return m ? [Number(m[1]), Number(m[2] || 0)] : null; };

// Instante UTC (Date) de "data ISO + horário + fuso" da fonte; null se faltar algo ou o fuso for ambíguo.
export function instanteUtc(isoDate, horario, fuso) {
  const off = Object.hasOwn(OFFSET, norm(fuso)) ? OFFSET[norm(fuso)] : null;
  const hm = horaMin(horario || '');
  if (off === null || !hm || !/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate))) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hm[0] - off, hm[1]));
}

const icsTexto = (t) => String(t).replace(/[\\;,]/g, (c) => `\\${c}`).replace(/[\r\n]+/g, ' ');
const icsUtc = (dt) => dt.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
// Arquivo .ics (RFC 5545) de um item do calendário: com horário e fuso conhecidos, evento de 2 h; senão, dia inteiro.
/** @param {{ nome: string, iso: string, horario?: string, fuso?: string, onde?: string[] }} item @param {string} [uid] */
export function icsEvento({ nome, iso: dia, horario, fuso, onde = [] }, uid = 'popcrash') {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dia))) return '';
  const ini = instanteUtc(dia, horario, fuso);
  const prox = new Date(Date.UTC(...dia.split('-').map((n, i) => Number(n) - (i === 1 ? 1 : 0))) + 86_400_000).toISOString().slice(0, 10);
  const quando = ini
    ? [`DTSTART:${icsUtc(ini)}`, `DTEND:${icsUtc(new Date(ini.getTime() + 2 * 3_600_000))}`]
    : [`DTSTART;VALUE=DATE:${dia.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${prox.replace(/-/g, '')}`];
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PopCrash//Agenda//PT', 'BEGIN:VEVENT', `UID:${icsTexto(uid)}-${dia}@popcrash.com.br`,
    `DTSTAMP:${icsUtc(new Date(`${dia}T00:00:00Z`))}`, ...quando, `SUMMARY:${icsTexto(nome)}`,
    ...(onde.length ? [`LOCATION:${icsTexto(onde.join(', '))}`] : []), 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}

// "agora", "há 5 min", "há 2 h", "há 3 dias" (texto do leitor, calculado no navegador).
export function tempoRelativo(isoDt, agora = new Date()) {
  const t = Date.parse(isoDt);
  if (Number.isNaN(t)) return '';
  const min = Math.max(0, Math.round((agora.getTime() - t) / 60_000));
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} dia${h >= 36 ? 's' : ''}`;
}
