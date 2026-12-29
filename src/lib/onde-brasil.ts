// "Onde assistir" do painel mostra só o que o leitor consegue ver no Brasil. As matérias citam o que está na fonte
// (canal japonês, cinema no Japão), então o painel filtra por esta lista: serviço fora dela não aparece. Estar aqui
// quer dizer que o serviço funciona no Brasil; o catálogo de cada título continua sendo o que a matéria informa.
const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

const SERVICOS = new Set([
  'netflix', 'crunchyroll', 'disney+', 'disney plus', 'prime video', 'amazon prime video', 'amazon prime', 'hbo max', 'max', 'hbo',
  'globoplay', 'paramount+', 'paramount plus', 'apple tv', 'apple tv+', 'apple tv plus', 'youtube', 'pluto tv', 'mubi', 'telecine',
  'looke', 'claro tv+', 'mercado play', 'universal+', 'filmelier+', 'reserva imovision', 'samsung tv plus', 'tv globo', 'globo', 'sbt',
  'tv cultura', 'band', 'record', 'tnt', 'warner channel', 'sony channel', 'axn', 'cartoon network', 'adult swim',
]);
const BRASIL = /\bbrasil(eir[oa]s?)?\b/;
const REGIAO_COM_BRASIL = /\bbrasil|america latina|america do sul|latam|mundial|mundo|global/;

// Cinema só entra quando a matéria diz que é no Brasil ("cinemas brasileiros"); "Netflix (Brasil)" vale como Netflix.
export function temNoBrasil(servico: string, regiao = ''): boolean {
  const s = norm(servico);
  if (!s || (regiao && !REGIAO_COM_BRASIL.test(norm(regiao)))) return false;
  if (/\bcinemas?\b/.test(s)) return BRASIL.test(`${s} ${norm(regiao)}`);
  return SERVICOS.has(s.replace(/\s*(?:\(brasil\)|(?:no |do )?brasil)$/, ''));
}
