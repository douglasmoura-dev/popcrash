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
