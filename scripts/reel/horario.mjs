// Horários do Reel. Hora em que o vídeo é feito -> hora em que o site publica (vercel.json); as 2 h entre as duas são a folga para rever.
export const PUBLICA = { 10: 12, 16: 18, 19: 21 };
const FUSO = { timeZone: 'America/Sao_Paulo' };
const horaBrasilia = (d) => Number(d.toLocaleString('en-GB', { ...FUSO, hour: '2-digit', hourCycle: 'h23' }));
export const diaBrasilia = (d = new Date()) => d.toLocaleDateString('sv-SE', FUSO);

/** Horário a fazer agora, ou null. Horário perdido (worker parado) não acumula: o vídeo sairia junto do seguinte. */
export function horarioAtual(horas = process.env.REEL_HORAS, d = new Date()) {
  const h = horaBrasilia(d);
  return String(horas || '').split(',').map((x) => Number(x.trim())).find((x) => PUBLICA[x] && h >= x && h < PUBLICA[x]) ?? null;
}
