// Vista do bloco Mapa (#208): projeção equirretangular igual à de /a2ui/mundo.svg (x = lon + 180, y = 90 - lat),
// recortada nos pontos com folga. Puro (SSR e ilha usam o mesmo cálculo, sem hidratação diferente).
export const MUNDO = { src: '/a2ui/mundo.svg', w: 360, h: 180 };
const MIN_SPAN = 12; // graus: cidades vizinhas não viram um zoom sem contexto
const RAZAO = [1.25, 2.2]; // largura/altura da vista

export function vistaMapa(locais = []) {
  const pts = locais.map((l, i) => ({ i, n: i + 1, l, x: l.geo ? l.geo.lon + 180 : NaN, y: l.geo ? 90 - l.geo.lat : NaN })).filter((p) => Number.isFinite(p.x));
  if (!pts.length) return null;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  let w = Math.max(MIN_SPAN, (Math.max(...xs) - Math.min(...xs)) * 1.8), h = Math.max(MIN_SPAN / 2, (Math.max(...ys) - Math.min(...ys)) * 1.8);
  if (w / h < RAZAO[0]) w = h * RAZAO[0];
  if (w / h > RAZAO[1]) h = w / RAZAO[1];
  w = Math.min(w, MUNDO.w); h = Math.min(h, MUNDO.h);
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const x = Math.min(Math.max(cx - w / 2, 0), MUNDO.w - w), y = Math.min(Math.max(cy - h / 2, 0), MUNDO.h - h);
  const r = +(w * 0.02).toFixed(3);
  const f = (v) => +v.toFixed(3);
  return { viewBox: `${f(x)} ${f(y)} ${f(w)} ${f(h)}`, r, pontos: pts.map((p) => ({ ...p, x: f(p.x), y: f(p.y) })) };
}

// Camadas presentes, na ordem em que aparecem.
export const camadasDe = (locais = []) => [...new Map(locais.filter((l) => l.camada).map((l) => [l.camada.toLowerCase(), l.camada])).values()];
