// Pipeline editorial (issue #95): proveniência por bloco, checagem antes de publicar e edição/reordenação
// dos blocos A2UI no /admin. Só funções puras sobre blocos já validados por scripts/a2ui.mjs (sem schema novo):
// a superfície é remontada com buildSurface, que revalida catálogo e mantém as evidências gravadas.
import { CODE_ONLY, buildSurface, withSurface, splitContent } from './a2ui.mjs';
import { paragraphs } from './visual-plan.mjs';
import { COMPONENTS, CONTAINERS, FIGURA_BLOCKS, MEDIA_SLOT, abaRotulo, mapLeaves } from './a2ui-catalog.mjs';
import { readDoc, fromLegacy, withDoc, stripDoc } from './article-doc.mjs';
import { consistencyChecks } from './consistencia.mjs';

// Origem de cada bloco, para o editor separar evidência de ilustração:
// - codigo: montado e conferido pelo código (vídeo oficial, imagens com licença), nunca pela IA;
// - evidencia: dado sustentado por trechos da fonte (gravados em @metadata.evidencias);
// - ilustracao: sem evidência gravada (resumo, quiz, enquete): não pode ser lido como fato verificado.
export function provenance(b) {
  if (CODE_ONLY.has(b?.component)) return { kind: 'codigo', label: 'Conferido pelo código' };
  if (Array.isArray(b?.evidencias) && b.evidencias.length) return { kind: 'evidencia', label: `Evidência da fonte (${b.evidencias.length})` };
  return { kind: 'ilustracao', label: 'Ilustração, sem evidência' };
}

// Componentes que afirmam fatos (números, datas, fichas): sem evidência, o editor precisa conferir.
const FACTUAL = new Set(['FichaJogo', 'FichaTitulo', 'Numeros', 'Barras', 'Tabela', 'Cronologia', 'Calendario', 'Elenco', 'Comparacao']);

// Licença padrão por origem do bloco (gravada na geração; o editor vê no /admin).
export function licencaPadrao(b) {
  if (b?.component === 'Trailer') return 'Vídeo oficial no YouTube (incorporação)';
  if (b?.component === 'Galeria') return 'Crédito e licença por imagem';
  if (Array.isArray(b?.evidencias) && b.evidencias.length) return 'Fatos da fonte citada, reescritos pelo PopCrash';
  return 'Ilustração editorial do PopCrash';
}

// Carimba fonte e licença em cada componente da superfície (fill-news, ao gravar). Não sobrescreve o que já tem.
export function stampProvenance(surface, { url } = {}) {
  const comps = surface?.createSurface?.components;
  if (!Array.isArray(comps)) return surface;
  const fonte = typeof url === 'string' && url.startsWith('https://') ? url : undefined;
  const components = comps.map((c) => {
    if (!c || c.id === 'root') return c;
    const meta = c['@metadata'] || {};
    const flat = { ...c, evidencias: meta.evidencias };
    return { ...c, '@metadata': { ...meta, ...(meta.fonte || !fonte ? {} : { fonte }), ...(meta.licenca ? {} : { licenca: licencaPadrao(flat) }) } };
  });
  return { ...surface, createSurface: { ...surface.createSurface, components } };
}

const MAX_APOS = 30;
const clampApos = (n, total) => Math.max(0, Math.min(Number(n), Math.min(total, MAX_APOS)));

// #199: coordenadas dos pontos da ImagemAnotada (a IA nunca escreve posição; só o editor no /admin).
// value = JSON [{x,y}|null, ...] na ordem dos pontos, 0 a 1; null tira o marcador. Vale no bloco ou dentro de container.
const coordOk = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
function lerCoords(value) {
  let coords;
  try { coords = JSON.parse(String(value)); } catch { throw new Error('coordenadas inválidas'); }
  if (!Array.isArray(coords)) throw new Error('coordenadas inválidas');
  return coords;
}
const pontoCom = (p, c) => {
  const { x, y, ...resto } = p;
  return coordOk(c?.x) && coordOk(c?.y) ? { ...resto, x: c.x, y: c.y } : resto;
};
function comPontos(list, i, value) {
  const coords = lerCoords(value);
  let achou = false;
  const set = (b) => {
    if (b?.component !== 'ImagemAnotada' || achou) return b;
    achou = true;
    return { ...b, pontos: b.pontos.map((p, k) => pontoCom(p, coords[k])) };
  };
  list[i] = CONTAINERS.has(list[i].component) ? mapLeaves([list[i]], set)[0] : set(list[i]);
  if (!achou) throw new Error('o bloco não tem imagem anotada');
  return list;
}

// Catálogo para o "Adicionar bloco" do /admin: blocos que a redação pode preencher (os do código, como vídeo e
// imagens com licença, ficam de fora). O exemplo vem do prompt do registro; sem prompt, um esqueleto pelos props.
function primeiroJson(txt) {
  const at = txt.indexOf('{');
  if (at < 0) return null;
  let depth = 0, str = false;
  for (let i = at; i < txt.length; i++) {
    const ch = txt[i];
    if (str) { if (ch === '\\') i++; else if (ch === '"') str = false; continue; }
    if (ch === '"') str = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) { try { return JSON.parse(txt.slice(at, i + 1)); } catch { return null; } }
  }
  return null;
}
// Campos de "object[]{a,b:number,c?}" no nível de cima (ignora o que está dentro de chaves/parênteses internos).
function camposDe(inner) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of inner) {
    if ('{([' .includes(ch)) depth++;
    if ('})]'.includes(ch)) depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out.map((f) => f.trim()).filter(Boolean).map((f) => { const m = f.match(/^(\w+)\??\s*(?::\s*(.*))?$/); return m ? [m[1], m[2] ?? 'string'] : null; })
    .filter((x) => x && !/só código/.test(x[1]));
}
function vazio(t) {
  const obj = t.match(/^object(\[\])?\{(.*)\}/);
  if (obj) {
    const o = Object.fromEntries(camposDe(obj[2]).map(([k, tk]) => [k, vazio(tk)]));
    return obj[1] ? [o] : o;
  }
  if (/^string\[\]\[\]/.test(t)) return [['']];
  if (/^string\[\]/.test(t)) return [''];
  if (/\[\]/.test(t)) return [];
  return /^number/.test(t) ? 0 : /^boolean/.test(t) ? false : '';
}
export function exemploBloco(name) {
  const def = Object.hasOwn(COMPONENTS, name) ? COMPONENTS[name] : null;
  if (!def) return null;
  const ex = typeof def.prompt === 'string' ? primeiroJson(def.prompt) : null;
  if (ex?.component === name) return ex;
  const props = Object.fromEntries(Object.entries(def.props ?? {}).filter(([, t]) => !/só código/.test(String(t).replace(/\{.*\}/, ''))).map(([k, t]) => [k, vazio(String(t))]));
  return { component: name, ...props };
}
// Figuras pedem imagem resolvida pela biblioteca; Controle liga estado; AoVivo é do worker.
const FORA_DO_ADMIN = new Set(['Controle', 'AoVivo', 'Camadas']);
export const CATALOGO_ADMIN = Object.keys(COMPONENTS)
  .filter((k) => COMPONENTS[k].origem === 'ia' && !CONTAINERS.has(k) && !CODE_ONLY.has(k) && !FORA_DO_ADMIN.has(k) && !FIGURA_BLOCKS.has(k))
  .map((k) => ({ name: k, rotulo: abaRotulo(k) || k, exemplo: exemploBloco(k) }))
  .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
const NO_CATALOGO = new Set(CATALOGO_ADMIN.map((c) => c.name));

// Bloco novo escrito no /admin: JSON de um componente do catálogo da redação. A validação de campos é a do
// buildSurface (editContent confere que ele não caiu); sem fonte, fica como ilustração editorial.
function novoBloco(value) {
  let b;
  try { b = typeof value === 'string' ? JSON.parse(value) : value; } catch { throw new Error('JSON do bloco inválido'); }
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Error('JSON do bloco inválido');
  if (!NO_CATALOGO.has(b.component)) throw new Error('componente fora do catálogo');
  const { apos, evidencias, '@metadata': _m, ...props } = b;
  return { ...props, licenca: 'Inserido pela redação no /admin' };
}

// Fotos do meio da matéria (Ilustração, Galeria, imagem de Secao/fichas, figuras): cada uma com um endereço
// "bloco:nó:campo:posição" (nó = ordem do bloco e dos filhos dele, em profundidade) para o /admin trocar.
// Douglas (16/12, "queria colocar a imagem em um"): também lista os lugares vazios onde cabe imagem (vazio: true):
// "imagem" dos blocos com slot (MEDIA_SLOT) e a figura de cada camada (Comparação/Camadas) e quadro (Storyboard).
const CAMPOS_FOTO = ['imagem', 'figura', 'imagens', 'paginas', 'camadas', 'quadros'];
const DENTRO = new Set(['camadas', 'quadros']); // a imagem fica em item.figura
function nos(b, out = []) {
  out.push(b);
  if (Array.isArray(b?.filhos)) for (const f of b.filhos) nos(f, out);
  return out;
}
const temUrl = (img) => typeof img?.url === 'string' && img.url !== '';
// Lugares de imagem de um nó: [{ campo, k, img }] (img null = vazio, cabe uma).
function lugares(no) {
  const out = [];
  for (const campo of CAMPOS_FOTO) {
    const v = no?.[campo];
    if (DENTRO.has(campo)) {
      (Array.isArray(v) ? v : []).forEach((item, k) => out.push({ campo, k, img: temUrl(item?.figura) ? item.figura : null }));
      continue;
    }
    const lista = Array.isArray(v) ? v : v && typeof v === 'object' ? [v] : [];
    lista.forEach((img, k) => { if (temUrl(img)) out.push({ campo, k, img }); });
    if (campo === 'imagem' && !lista.some(temUrl) && (MEDIA_SLOT.has(no?.component) || no?.component === 'Ilustracao')) out.push({ campo, k: 0, img: null });
  }
  return out;
}
export function fotosDosBlocos(blocks, { vazios = false } = {}) {
  const out = [];
  (Array.isArray(blocks) ? blocks : []).forEach((b, i) => nos(b).forEach((no, n) => {
    for (const { campo, k, img } of lugares(no)) {
      if (!img && !vazios) continue;
      const base = { ref: `${i}:${n}:${campo}:${k}`, bloco: no.component, indice: i, dica: String(no.titulo ?? no.obra ?? '').slice(0, 80) };
      out.push(img
        ? { ...base, url: img.url, alt: String(img.alt ?? ''), credito: String(img.credito ?? ''), licenca: String(img.licenca ?? ''), pagina: String(img.pagina ?? '') }
        : { ...base, vazio: true, url: '', alt: '', credito: '', licenca: '', pagina: '' });
    }
  }));
  return out;
}
function lerFoto(value) {
  let v;
  try { v = typeof value === 'string' ? JSON.parse(value) : value; } catch { throw new Error('foto inválida'); }
  const [i, n, campo, k] = String(v?.ref ?? '').split(':');
  const pos = { bi: Number(i), ni: Number(n), campo, ki: Number(k) };
  if (!CAMPOS_FOTO.includes(campo) || ![pos.bi, pos.ni, pos.ki].every(Number.isInteger)) throw new Error('foto não encontrada');
  const credito = String(v?.credito ?? '').trim();
  if (!credito) throw new Error('falta o crédito da foto');
  return { v, pos, credito };
}
// Objeto da foto no lugar pedido; lugar vazio (que aceita imagem) ganha um objeto novo.
function fotoNo(no, campo, ki) {
  const lugar = lugares(no).find((l) => l.campo === campo && l.k === ki);
  if (!lugar) throw new Error('foto não encontrada');
  if (lugar.img) return lugar.img;
  const novo = {};
  if (DENTRO.has(campo)) no[campo][ki].figura = novo;
  else no.imagem = novo;
  return novo;
}
const dimOk = (d) => Number.isInteger(d) && d > 0;
function aplicaFoto(alvo, v, credito, dica) {
  Object.assign(alvo, { url: String(v.url ?? ''), credito, licenca: String(v.licenca ?? '').trim() || alvo.licenca || 'Uso editorial' });
  if (typeof v.alt === 'string' && v.alt.trim()) alvo.alt = v.alt.trim();
  if (!alvo.alt) alvo.alt = dica || 'Imagem da matéria'; // imagem resolvida precisa de texto alternativo
  delete alvo.pagina;
  if (typeof v.pagina === 'string' && v.pagina) alvo.pagina = v.pagina;
  for (const d of ['width', 'height']) { if (dimOk(v[d])) alvo[d] = v[d]; else delete alvo[d]; }
}
function trocaFoto(list, value) {
  const { v, pos, credito } = lerFoto(value);
  if (!list[pos.bi]) throw new Error('foto não encontrada');
  const clone = structuredClone(list[pos.bi]);
  const no = nos(clone)[pos.ni];
  const item = DENTRO.has(pos.campo) ? no?.[pos.campo]?.[pos.ki] : null;
  const dica = String(item?.rotulo ?? item?.legenda ?? no?.titulo ?? no?.obra ?? '').trim().slice(0, 200);
  aplicaFoto(fotoNo(no, pos.campo, pos.ki), v, credito, dica);
  list[pos.bi] = clone;
  return list;
}

// Aplica uma operação do editor na lista de blocos. Devolve lista nova (não muda a original).
// op: { type: 'up'|'down'|'remove', index } ou { type: 'apos', index, value } (parágrafo depois do qual entra).
function troca(list, i, type) {
  const j = type === 'up' ? i - 1 : i + 1;
  if (j < 0 || j >= list.length) return list;
  [list[i], list[j]] = [list[j], list[i]];
  // Com posição fixa no texto, trocar a ordem também troca a posição (senão a troca não aparece na matéria).
  if (Number.isInteger(list[i].apos) && Number.isInteger(list[j].apos)) [list[i].apos, list[j].apos] = [list[j].apos, list[i].apos];
  return list;
}
function posicao(list, i, value, total) {
  const v = Number(value);
  if (!Number.isInteger(v)) throw new Error('posição inválida');
  list[i].apos = clampApos(v, total);
  return list;
}
function adiciona(list, op, total) {
  const v = Number(op.apos);
  return [...list, { ...novoBloco(op.value), ...(Number.isInteger(v) ? { apos: clampApos(v, total) } : {}) }];
}
// Fotos das pessoas do Elenco (Douglas, 16/12): value = JSON [{ k, foto }] (k = posição da pessoa; foto null tira).
// Só passa foto do TMDB ou do Commons com crédito e página (validação do Elenco em a2ui.mjs).
const elencoDe = (b) => nos(b).find((n) => n?.component === 'Elenco' && Array.isArray(n.pessoas));
function lerPessoas(value) {
  let v;
  try { v = JSON.parse(String(value)); } catch { throw new Error('fotos inválidas'); }
  if (!Array.isArray(v) || !v.length || v.length > 12) throw new Error('fotos inválidas');
  return v;
}
function fotosDasPessoas(list, i, op) {
  const clone = structuredClone(list[i]);
  const elenco = elencoDe(clone);
  if (!elenco) throw new Error('esse bloco não tem pessoas');
  for (const { k, foto } of lerPessoas(op.value)) {
    const p = elenco.pessoas[Number(k)];
    if (!p || typeof p !== 'object') throw new Error('pessoa não encontrada');
    if (!foto) { delete p.foto; continue; }
    p.foto = { url: String(foto.url ?? ''), credito: String(foto.credito ?? ''), pagina: String(foto.pagina ?? '') };
    if (foto.licenca) p.foto.licenca = String(foto.licenca);
  }
  list[i] = clone;
  return list;
}
// Endereços das fotos de pessoas que ficaram no bloco i (para conferir se a validação aceitou).
export const fotosDoElenco = (blocks, i) => (elencoDe(blocks?.[i])?.pessoas || []).map((p) => p?.foto?.url).filter(Boolean);

// Operações sobre um bloco existente (index) e as que não apontam para um (add, foto).
const POR_INDICE = {
  remove: (list, i) => list.filter((_, j) => j !== i),
  up: (list, i) => troca(list, i, 'up'),
  down: (list, i) => troca(list, i, 'down'),
  apos: (list, i, op, total) => posicao(list, i, op.value, total),
  pontos: (list, i, op) => comPontos(list, i, op.value),
  pessoas: (list, i, op) => fotosDasPessoas(list, i, op),
};
const SEM_INDICE = {
  add: (list, op, total) => adiciona(list, op, total),
  foto: (list, op) => trocaFoto(list, op.value),
};
export function editBlocks(blocks, op, { total = MAX_APOS } = {}) {
  const list = blocks.map((b) => ({ ...b }));
  const type = String(op?.type ?? '');
  if (Object.hasOwn(SEM_INDICE, type)) return SEM_INDICE[type](list, op, total);
  const i = Number(op?.index);
  if (!Number.isInteger(i) || i < 0 || i >= list.length) throw new Error('bloco inválido');
  if (!Object.hasOwn(POR_INDICE, type)) throw new Error('operação inválida');
  return POR_INDICE[type](list, i, op, total);
}

// Content novo com os blocos editados. Sem bloco válido, a superfície sai e fica só o texto.
// Os blocos lidos vêm achatados (apos/evidencias soltos): voltam para @metadata para buildSurface manter as evidências.
const asComponent = ({ apos, evidencias, fonte, licenca, ...props }) => ({ ...props, '@metadata': { apos, evidencias, fonte, licenca } });
export function contentWithBlocks(content, blocks) {
  return withSurface(content, blocks.length ? buildSurface(blocks.map(asComponent)) : null);
}

// Executa a operação direto no content (o que a server action do /admin usa).
// Se a matéria já tem o documento editorial (#93, <!--pcdoc:--> no fim), ele é recomposto com a mesma intenção,
// para o documento não ficar com os blocos antigos.
export function editContent(content, op) {
  const { html, blocks } = splitContent(stripDoc(content));
  const next = editBlocks(blocks, op, { total: paragraphs(html).length });
  const edited = contentWithBlocks(stripDoc(content), next);
  if (op?.type === 'add' && splitContent(edited).blocks.length < next.length) {
    throw new Error('o bloco não passou na validação: confira os campos do exemplo (ou a matéria já está no limite de blocos)');
  }
  if (op?.type === 'foto') {
    const url = JSON.parse(String(op.value)).url;
    if (!fotosDosBlocos(splitContent(edited).blocks).some((f) => f.url === url)) throw new Error('a foto nova não passou na validação (endereço, texto alternativo ou crédito)');
  }
  if (op?.type === 'pessoas') {
    const ficou = new Set(fotosDoElenco(splitContent(edited).blocks, Number(op.index)));
    if (lerPessoas(op.value).some((x) => x.foto && !ficou.has(String(x.foto.url)))) throw new Error('a foto não passou na validação (só TMDB ou Commons com crédito)');
  }
  const atual = readDoc(content);
  if (atual.origem !== 'documento') return edited;
  return withDoc(edited, fromLegacy(edited, { intencao: atual.doc.intencao }));
}

// Estrutura editorial para o preview: intenção, origem (documento gravado ou migrado do legado) e seções.
export function editorialStructure(post) {
  const { doc, origem } = readDoc(post?.content, { title: String(post?.title ?? '') });
  if (!doc) return null;
  return {
    intencao: doc.intencao,
    origem,
    secoes: doc.secoes.map((s) => ({
      papel: s.papel,
      titulo: s.titulo,
      blocos: s.blocos.map((b) => (b.tipo === 'a2ui' ? `A2UI ${b.bloco.component}` : b.tipo)),
    })),
  };
}

const CREDIT_TAIL = /<p><em>Imagem: [^<]*<\/em><\/p>\s*$/;
const MIN_PARAGRAPHS = 3;

// Checagem editorial antes de publicar: lista de problemas com nível (bloqueia/aviso).
// "bloqueia" = não deveria ir ao ar assim; "aviso" = o editor confere.
/** @param {Record<string, unknown>} post @param {{ outras?: Record<string, unknown>[] }} [opts] */
export function editorialChecks(post, { outras = [] } = {}) {
  const issues = [];
  const add = (level, msg) => issues.push({ level, msg });
  const { html, blocks } = splitContent(stripDoc(post?.content));
  if (!String(post?.title ?? '').trim()) add('bloqueia', 'Matéria sem título.');
  if (!post?.cover_url) add('bloqueia', 'Matéria sem capa.');
  else if (!String(post?.cover_credit ?? '').trim() && !CREDIT_TAIL.test(html)) add('bloqueia', 'Capa sem crédito.');
  if (!post?.source_url) add('bloqueia', 'Sem link da fonte.');
  const paras = paragraphs(html).filter((p) => p.trim()).length;
  if (paras < MIN_PARAGRAPHS) add('aviso', `Texto curto (${paras} parágrafo(s)).`);
  if (!String(post?.excerpt ?? '').trim()) add('aviso', 'Sem linha fina (excerpt).');
  blocks.forEach((b, i) => {
    if (FACTUAL.has(b.component) && provenance(b).kind === 'ilustracao') add('aviso', `Bloco ${i + 1} (${b.component}) afirma dados sem evidência gravada: confira na fonte.`);
    if (Number.isInteger(b.apos) && b.apos > paras) add('aviso', `Bloco ${i + 1} (${b.component}) aponta para depois do parágrafo ${b.apos}, mas o texto tem ${paras}: vai para o fim.`);
  });
  // #267: consistência factual e taxonomia (datas, prêmios, ranking, unidades, nicho). `outras` = matérias publicadas
  // que podem citar a mesma estreia (o /admin busca no banco); sem elas, só as checagens da própria matéria.
  for (const x of consistencyChecks(post, { outras })) add(x.level, x.msg);
  return { ok: !issues.some((x) => x.level === 'bloqueia'), issues };
}

// Texto do corpo para o editor: sem a superfície A2UI, sem o documento e sem a linha de crédito do fim.
export function bodyForEdit(content) {
  const { html } = splitContent(stripDoc(content));
  return html.replace(CREDIT_TAIL, '').trim();
}

// Troca o corpo mantendo superfície A2UI, crédito "Imagem:" do fim e (se havia) o documento, recomposto.
// clean: sanitizador do site (cleanHtml), passado por quem chama. Corpo vazio é recusado.
export function editText(content, body, clean) {
  const novo = clean(String(body ?? '')).trim();
  if (!paragraphs(novo).some((p) => p.trim())) throw new Error('o texto ficou vazio');
  const base = stripDoc(content);
  const { html } = splitContent(base);
  const credito = html.match(CREDIT_TAIL)?.[0] ?? '';
  const surface = base.slice(0, base.length - html.length);
  const edited = `${surface}${novo}${credito}`;
  const atual = readDoc(content);
  return atual.origem === 'documento' ? withDoc(edited, fromLegacy(edited, { intencao: atual.doc.intencao })) : edited;
}
