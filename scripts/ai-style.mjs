// Clichês típicos de texto de IA. Reescrita com eles é refeita; se continuar com 2 ou mais, é descartada.
const CLICHES = [
  'em um mundo onde', 'num mundo onde', 'vale ressaltar', 'vale destacar', 'vale lembrar', 'é importante destacar',
  'é importante ressaltar', 'é importante notar', 'cabe destacar', 'cabe ressaltar', 'não é de hoje',
  'promete revolucionar', 'promete agitar', 'sem sombra de dúvidas', 'sem dúvida alguma', 'em suma', 'em resumo',
  'em conclusão', 'por fim, vale', 'no cenário atual', 'nos dias de hoje', 'cada vez mais', 'mergulhar', 'mergulhe',
  'jornada épica', 'experiência imersiva', 'não deixe de', 'fique ligado', 'resta saber', 'só o tempo dirá',
  'o futuro dirá', 'divisor de águas', 'um marco', 'promete conquistar', 'eleva o patamar', 'novo patamar',
];

const norm = (s) => String(s).replace(/<[^>]+>/g, ' ').toLowerCase().replace(/\s+/g, ' ');

// Lista dos clichês encontrados no texto (cada um conta uma vez).
export function aiCliches(text) {
  const t = norm(text);
  return CLICHES.filter((c) => t.includes(c));
}

export const MAX_CLICHES = 1;
export const tooAi = (text) => aiCliches(text).length > MAX_CLICHES;
