// Blocos A2UI das matérias (formato A2UI v1.0, catálogo próprio do PopCrash).
// Usado pelo fill-news (gerar e gravar) e pelo site (ler e renderizar no servidor).
// A superfície vai no começo do content como comentário HTML <!--a2ui:BASE64URL-->:
// sem mudança de schema, invisível para cleanHtml/stripTags e para o crédito no fim do texto.

export const CATALOG_ID = 'https://popcrash.com.br/a2ui/catalog/v1';

const MARK = /^\s*<!--a2ui:([A-Za-z0-9_-]+)-->/;
const MAX_BLOCKS = 5;

const str = (v, max) => (typeof v === 'string' ? v.replace(/<[^>]*>/g, ' ').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const list = (v, max, len) => (Array.isArray(v) ? v.map((x) => str(x, len)).filter(Boolean).slice(0, max) : []);
const norm = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// Confere que o texto aparece na fonte (fatos da ficha e números não podem ser inventados).
const inSource = (v, source) => !source || norm(source).includes(norm(v));
const digitsInSource = (v, source) => {
  if (!source) return true;
  const nums = v.match(/\d+(?:[.,]\d+)?/g);
  return !!nums && nums.every((n) => source.includes(n));
};

// Validadores por componente: só props conhecidas e texto puro. Inválido vira null.
function fichaJogo(c, source) {
  const nome = str(c.nome, 80);
  if (!nome || !inSource(nome, source)) return null;
  const keep = (v) => v && inSource(v, source);
  const out = { component: 'FichaJogo', nome };
  const plataformas = list(c.plataformas, 8, 30).filter(keep);
  if (plataformas.length) out.plataformas = plataformas;
  for (const k of ['lancamento', 'desenvolvedora', 'publicadora', 'genero']) {
    const v = str(c[k], 60);
    if (keep(v)) out[k] = v;
  }
  return Object.keys(out).length > 2 ? out : null;
}

function trailer(c) {
  const videoId = str(c.videoId, 11);
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return null;
  return { component: 'Trailer', videoId, titulo: str(c.titulo, 100) || 'Trailer' };
}

const lado = (l) => ({ rotulo: str(l?.rotulo, 40), itens: list(l?.itens, 6, 120) });
const ladoOk = (l) => l.rotulo && l.itens.length > 0;
function comparacao(c) {
  const esquerda = lado(c.esquerda);
  const direita = lado(c.direita);
  if (!ladoOk(esquerda) || !ladoOk(direita)) return null;
  return { component: 'Comparacao', titulo: str(c.titulo, 80), esquerda, direita };
}

function destaques(c) {
  const itens = list(c.itens, 5, 160);
  return itens.length >= 2 ? { component: 'Destaques', titulo: str(c.titulo, 60) || 'Em resumo', itens } : null;
}

// Número da fonte em qualquer grafia comum (12.5, 12,5, 1.234, 1234).
const numInSource = (n, source) => {
  if (!source) return true;
  const forms = [String(n), String(n).replace('.', ','), n.toLocaleString('pt-BR'), n.toLocaleString('en-US')];
  return forms.some((f) => source.includes(f));
};

// Barras: compara um número entre vários itens (ex.: demissões por publisher). Valores precisam estar na fonte.
function barras(c, source) {
  const itens = (Array.isArray(c.itens) ? c.itens : [])
    .map((i) => ({ rotulo: str(i?.rotulo, 40), valor: typeof i?.valor === 'number' ? i.valor : Number(String(i?.valor ?? '').replace(',', '.')) }))
    .filter((i) => i.rotulo && Number.isFinite(i.valor) && i.valor >= 0 && numInSource(i.valor, source))
    .slice(0, 8);
  if (itens.length < 2 || !itens.some((i) => i.valor > 0)) return null;
  return { component: 'Barras', titulo: str(c.titulo, 80), unidade: str(c.unidade, 16), itens };
}

// Tabela: itens em linhas e atributos em colunas (2 a 4 colunas, 2 a 8 linhas). Números das células na fonte.
function tabela(c, source) {
  const colunas = list(c.colunas, 4, 30);
  if (colunas.length < 2) return null;
  const linhas = (Array.isArray(c.linhas) ? c.linhas : [])
    .map((l) => (Array.isArray(l) ? l.slice(0, colunas.length).map((x) => str(typeof x === 'number' ? String(x) : x, 60)) : []))
    .filter((l) => l.length === colunas.length && l[0] && l.every((x) => !/\d/.test(x) || digitsInSource(x, source)))
    .slice(0, 8);
  return linhas.length >= 2 ? { component: 'Tabela', titulo: str(c.titulo, 80), colunas, linhas } : null;
}

function numeros(c, source) {
  const itens = (Array.isArray(c.itens) ? c.itens : [])
    .map((i) => ({ valor: str(i?.valor, 24), rotulo: str(i?.rotulo, 60) }))
    .filter((i) => i.valor && i.rotulo && digitsInSource(i.valor, source))
    .slice(0, 4);
  return itens.length >= 2 ? { component: 'Numeros', itens } : null;
}

const VALIDATORS = { FichaJogo: fichaJogo, Trailer: trailer, Comparacao: comparacao, Destaques: destaques, Numeros: numeros, Barras: barras, Tabela: tabela };

// Valida um bloco contra o catálogo. Com source, fatos da ficha e números também precisam estar na fonte.
function block(c, source) {
  const validate = Object.hasOwn(VALIDATORS, c?.component) ? VALIDATORS[c.component] : null;
  const out = validate ? validate(c, source) : null;
  // "apos": parágrafo depois do qual o bloco aparece no meio do texto (como numa resposta de chat).
  if (out && Number.isInteger(c.apos) && c.apos >= 0 && c.apos <= 30) out.apos = c.apos;
  return out;
}

// Recebe a lista de blocos (da IA ou do banco) e monta a superfície A2UI validada, ou null.
// source: texto da notícia original; quando dado, fatos da ficha e números precisam estar nele.
export function buildSurface(blocks, source = '') {
  const valid = (Array.isArray(blocks) ? blocks : []).map((b) => block(b, source)).filter(Boolean);
  const seen = new Set();
  const unique = valid.filter((b) => (seen.has(b.component) ? false : seen.add(b.component))).slice(0, MAX_BLOCKS);
  if (!unique.length) return null;
  const ids = unique.map((_, i) => `b${i + 1}`);
  return {
    version: '1.0',
    createSurface: {
      surfaceId: 'materia',
      catalogId: CATALOG_ID,
      components: [{ id: 'root', component: 'Column', children: ids }, ...unique.map((b, i) => ({ id: ids[i], ...b }))],
    },
  };
}

// Blocos na ordem do root, revalidados na leitura (o que vem do banco não é confiável).
// Aqui a checagem é de estrutura e catálogo; a checagem de fatos contra a fonte é feita ao gravar (buildSurface).
export function surfaceBlocks(surface) {
  const s = surface?.createSurface;
  if (surface?.version !== '1.0' || s?.catalogId !== CATALOG_ID || !Array.isArray(s.components)) return [];
  const byId = new Map(s.components.map((c) => [c?.id, c]));
  const root = byId.get('root');
  if (root?.component !== 'Column' || !Array.isArray(root.children)) return [];
  return root.children.map((id) => block(byId.get(id))).filter(Boolean).slice(0, MAX_BLOCKS);
}

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64url');
const unb64 = (s) => Buffer.from(s, 'base64url').toString('utf8');

// Põe a superfície no começo do content (troca a que já existir).
export function withSurface(content, surface) {
  const body = stripSurface(content);
  return surface ? `<!--a2ui:${b64(JSON.stringify(surface))}-->${body}` : body;
}

export const stripSurface = (content = '') => String(content || '').replace(MARK, '');

// Separa o content em HTML e blocos. Marcador corrompido = sem blocos.
export function splitContent(content = '') {
  const m = String(content || '').match(MARK);
  if (!m) return { html: String(content || ''), blocks: [] };
  let blocks = [];
  try {
    blocks = surfaceBlocks(JSON.parse(unb64(m[1])));
  } catch {
    blocks = [];
  }
  return { html: stripSurface(content), blocks };
}

// IDs de vídeo do YouTube presentes no HTML original da fonte (Trailer só com vídeo que a fonte cita).
export function youtubeIds(html = '') {
  const ids = new Set();
  // Aceita barra escapada (URL dentro de JSON), miniatura (ytimg) e players "lite" (videoid="...").
  const re = /(?:youtube(?:-nocookie)?\.com\\?\/(?:embed\\?\/|watch\?v=|shorts\\?\/|live\\?\/|v\\?\/)|youtu\.be\\?\/|ytimg\.com\\?\/vi(?:_webp)?\\?\/|videoid=["'])([A-Za-z0-9_-]{11})/gi;
  for (const m of String(html).matchAll(re)) ids.add(m[1]);
  return [...ids];
}

// Texto dos blocos, para a checagem anti-cópia.
export function surfaceText(surface) {
  return surfaceBlocks(surface)
    .flatMap((b) => [b.titulo, b.nome, ...(b.itens || []).map((i) => (typeof i === 'string' ? i : i.rotulo)), ...(b.esquerda?.itens || []), ...(b.direita?.itens || []), ...(b.linhas || []).flat()])
    .filter(Boolean)
    .join(' ');
}
