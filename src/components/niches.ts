export const NICHES = [
  { key: 'games', label: 'Games' },
  { key: 'cultura_pop', label: 'Cultura Pop' },
  { key: 'tech_ai', label: 'Tech & IA' },
] as const;

export const nicheLabel = (key: string | null | undefined) =>
  NICHES.find((n) => n.key === key)?.label ?? (key ? key.replace(/_/g, ' ') : '');

// Datas sempre no fuso de Brasília (o servidor roda em UTC).
export const formatDate = (d: string | Date, long = false) => {
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: long ? 'long' : 'short',
    year: 'numeric',
  });
};
