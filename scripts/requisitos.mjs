// Requisitos de PC que o redator escreveu como listas ("Requisitos mínimos (1080p, 30 FPS)" + <ul> com
// "Processador: ..."). O motor transforma essas listas no bloco Requisitos e tira as listas do texto, para a
// matéria não repetir a mesma tabela duas vezes. Sem IA: só lê o HTML da própria matéria; os valores ainda
// passam pelo validador do bloco (cada um no trecho do nível certo na fonte).

const CAMPOS = [
  ['cpu', /^(processador|cpu)$/],
  ['gpu', /^(placa de video|placa grafica|gpu|video)$/],
  ['vram', /^(vram|memoria de video)$/],
  ['ram', /^(memoria|memoria ram|ram)$/],
  ['so', /^(sistema operacional|so|sistema)$/],
  ['armazenamento', /^(armazenamento|espaco em disco|espaco|disco|ssd)$/],
];
const norm = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const texto = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const NIVEL = /^requisitos?\s+(m[ií]nimos?|recomendados?|ultra|alto?s?|m[aá]ximos?|m[eé]dios?|baixos?|ideais?)\b/i;
// Subtítulo de requisitos seguido direto de uma lista.
const SECAO = /<(h2|h3)\b[^>]*>([\s\S]*?)<\/\1>\s*<ul\b[^>]*>([\s\S]*?)<\/ul>/gi;

function nivelDaSecao(titulo, lista) {
  const t = texto(titulo);
  const m = t.match(NIVEL);
  if (!m) return null;
  const nome = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase();
  const nivel = { nome };
  const extra = t.slice(m[0].length);
  const res = extra.match(/\b(720p|1080p|1440p|2160p|4K)\b/i);
  const fps = extra.match(/\b(\d{2,3})\s?FPS\b/i);
  if (res) nivel.resolucao = res[1];
  if (fps) nivel.fps = `${fps[1]} FPS`;
  for (const li of lista.match(/<li\b[^>]*>[\s\S]*?<\/li>/gi) || []) {
    const [rotulo, ...resto] = texto(li).split(':');
    const valor = resto.join(':').trim().replace(/\.$/, '');
    const campo = CAMPOS.find(([, re]) => re.test(norm(rotulo || '')))?.[0];
    if (!campo || !valor || nivel[campo]) continue;
    nivel[campo] = campo === 'ram' || campo === 'vram' ? (valor.match(/\d+\s?GB/i)?.[0] || valor) : valor.slice(0, 80);
  }
  return nivel.cpu || nivel.gpu ? nivel : null;
}

// Parágrafos contados como o site conta (p, ul, ol, blockquote): posição do bloco no texto sem as listas.
const contaParagrafos = (html) => (String(html).match(/<(p|ul|ol|blockquote)\b[^>]*>/gi) || []).length;

/**
 * @param {string} html content da matéria (sem a superfície A2UI)
 * @param {string} [jogo]
 * @returns {{ bloco: object, html: string } | null} bloco Requisitos (com "apos") e o HTML sem as listas.
 */
export function requisitosDoTexto(html = '', jogo = '') {
  const niveis = [];
  const secoes = [];
  for (const m of String(html).matchAll(SECAO)) {
    const nivel = nivelDaSecao(m[2], m[3]);
    if (!nivel || niveis.some((n) => norm(n.nome) === norm(nivel.nome))) continue;
    niveis.push(nivel);
    secoes.push({ ini: m.index, fim: m.index + m[0].length });
  }
  if (!niveis.length || niveis.length > 4) return null;
  // Subtítulo-mãe ("Requisitos para PC") logo antes da primeira lista sai junto, senão fica um título sem texto.
  const mae = String(html).slice(0, secoes[0].ini).match(/<(h2|h3)\b[^>]*>[^<]*requisit[^<]*<\/\1>\s*$/i);
  if (mae) secoes[0].ini -= mae[0].length;
  let novo = '';
  let at = 0;
  for (const s of secoes) {
    novo += String(html).slice(at, s.ini);
    at = s.fim;
  }
  novo += String(html).slice(at);
  const apos = contaParagrafos(String(html).slice(0, secoes[0].ini));
  return {
    bloco: { component: 'Requisitos', titulo: 'Requisitos para PC', ...(jogo ? { jogo } : {}), niveis, apos },
    html: novo,
  };
}
