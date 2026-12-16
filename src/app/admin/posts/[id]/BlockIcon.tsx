import type { Icone } from '@/lib/block-catalog';
import type { ReactElement } from 'react';

// Mini desenho de cada tipo de bloco (64x40), para o editor reconhecer sem ler o nome.
const A = 'var(--orange, #ff6a00)';
const C = 'currentColor';
const DESENHOS: Record<Icone, ReactElement> = {
  barras: <g fill={A}><rect x="6" y="22" width="9" height="14" rx="1" /><rect x="20" y="12" width="9" height="24" rx="1" /><rect x="34" y="6" width="9" height="30" rx="1" /><rect x="48" y="16" width="9" height="20" rx="1" opacity=".6" /></g>,
  linhas: <g fill="none" strokeWidth="2.5" strokeLinecap="round"><polyline points="4,32 18,24 32,26 46,12 60,8" stroke={A} /><polyline points="4,20 18,22 32,16 46,22 60,20" stroke={C} opacity=".5" /></g>,
  pizza: <g><circle cx="32" cy="20" r="16" fill={C} opacity=".25" /><path d="M32 20 L32 4 A16 16 0 0 1 47 26 Z" fill={A} /></g>,
  tabela: <g fill="none" stroke={C} strokeWidth="1.5" opacity=".8"><rect x="6" y="4" width="52" height="32" rx="2" /><line x1="6" y1="13" x2="58" y2="13" stroke={A} strokeWidth="3" /><line x1="6" y1="22" x2="58" y2="22" /><line x1="6" y1="29" x2="58" y2="29" /><line x1="24" y1="4" x2="24" y2="36" /><line x1="41" y1="4" x2="41" y2="36" /></g>,
  ficha: <g><rect x="6" y="4" width="18" height="32" rx="2" fill={A} /><g fill={C} opacity=".6"><rect x="29" y="7" width="28" height="4" rx="2" /><rect x="29" y="15" width="22" height="3" rx="1.5" /><rect x="29" y="22" width="25" height="3" rx="1.5" /><rect x="29" y="29" width="18" height="3" rx="1.5" /></g></g>,
  tempo: <g><line x1="6" y1="20" x2="58" y2="20" stroke={C} strokeWidth="2" opacity=".5" /><g fill={A}><circle cx="12" cy="20" r="4" /><circle cx="32" cy="20" r="4" /><circle cx="52" cy="20" r="4" /></g><g fill={C} opacity=".6"><rect x="6" y="28" width="12" height="3" rx="1.5" /><rect x="26" y="8" width="12" height="3" rx="1.5" /><rect x="46" y="28" width="12" height="3" rx="1.5" /></g></g>,
  citacao: <g><text x="6" y="30" fontSize="30" fontWeight="900" fill={A}>“</text><g fill={C} opacity=".6"><rect x="24" y="10" width="34" height="4" rx="2" /><rect x="24" y="18" width="30" height="4" rx="2" /><rect x="24" y="28" width="16" height="3" rx="1.5" fill={A} /></g></g>,
  lista: <g>{[8, 18, 28].map((y, i) => <g key={y}><text x="6" y={y + 6} fontSize="9" fontWeight="800" fill={A}>{i + 1}</text><rect x="16" y={y} width={40 - i * 8} height="5" rx="2.5" fill={C} opacity=".6" /></g>)}</g>,
  pessoas: <g>{[14, 32, 50].map((x) => <g key={x} fill={x === 32 ? A : C} opacity={x === 32 ? 1 : 0.55}><circle cx={x} cy="14" r="6" /><path d={`M${x - 9} 34 Q${x} 20 ${x + 9} 34 Z`} /></g>)}</g>,
  mapa: <g><path d="M6 8 L22 4 L42 10 L58 6 L58 34 L42 38 L22 32 L6 36 Z" fill={C} opacity=".25" /><circle cx="24" cy="18" r="4" fill={A} /><circle cx="44" cy="24" r="4" fill={A} /></g>,
  quiz: <g><rect x="6" y="4" width="52" height="10" rx="3" fill={C} opacity=".5" /><rect x="6" y="18" width="24" height="8" rx="3" fill={A} /><rect x="34" y="18" width="24" height="8" rx="3" fill={C} opacity=".4" /><rect x="6" y="29" width="24" height="8" rx="3" fill={C} opacity=".4" /><rect x="34" y="29" width="24" height="8" rx="3" fill={C} opacity=".4" /></g>,
  codigo: <g><rect x="4" y="4" width="56" height="32" rx="3" fill={C} opacity=".2" /><text x="10" y="25" fontSize="14" fontWeight="800" fill={A} fontFamily="monospace">{'</>'}</text></g>,
  passos: <g>{[8, 18, 28].map((y, i) => <g key={y}><rect x="6" y={y} width="7" height="7" rx="1.5" fill={i < 2 ? A : 'none'} stroke={A} /><rect x="18" y={y + 1} width={36 - i * 6} height="5" rx="2.5" fill={C} opacity=".6" /></g>)}</g>,
  radar: <g><polygon points="32,4 56,18 46,36 18,36 8,18" fill="none" stroke={C} opacity=".4" /><polygon points="32,10 48,19 40,30 22,32 14,18" fill={A} opacity=".7" /></g>,
  numeros: <g><rect x="4" y="6" width="26" height="28" rx="3" fill={C} opacity=".2" /><rect x="34" y="6" width="26" height="28" rx="3" fill={C} opacity=".2" /><text x="8" y="26" fontSize="14" fontWeight="900" fill={A}>42</text><text x="37" y="26" fontSize="14" fontWeight="900" fill={A}>7M</text></g>,
  nota: <g><path d="M10 32 A22 22 0 0 1 54 32" fill="none" stroke={C} strokeWidth="5" opacity=".3" /><path d="M10 32 A22 22 0 0 1 46 16" fill="none" stroke={A} strokeWidth="5" /><text x="24" y="34" fontSize="12" fontWeight="900" fill={C}>92</text></g>,
  resumo: <g><rect x="4" y="4" width="4" height="32" rx="2" fill={A} /><g fill={C} opacity=".6">{[8, 17, 26].map((y) => <rect key={y} x="14" y={y} width="44" height="5" rx="2.5" />)}</g></g>,
  comparar: <g><rect x="4" y="4" width="25" height="32" rx="3" fill={A} opacity=".8" /><rect x="35" y="4" width="25" height="32" rx="3" fill={C} opacity=".35" /><text x="27" y="25" fontSize="10" fontWeight="900" fill={C}>vs</text></g>,
  relogio: <g><circle cx="32" cy="20" r="15" fill="none" stroke={A} strokeWidth="3" /><path d="M32 11 L32 20 L39 24" stroke={C} strokeWidth="2.5" fill="none" strokeLinecap="round" /></g>,
  preco: <g><rect x="6" y="8" width="52" height="24" rx="4" fill={C} opacity=".2" /><text x="12" y="26" fontSize="14" fontWeight="900" fill={A}>R$ 99</text></g>,
  diagrama: <g><rect x="24" y="2" width="16" height="10" rx="2" fill={A} /><rect x="6" y="28" width="16" height="10" rx="2" fill={C} opacity=".5" /><rect x="42" y="28" width="16" height="10" rx="2" fill={C} opacity=".5" /><path d="M32 12 L14 28 M32 12 L50 28" stroke={C} strokeWidth="1.5" opacity=".6" /></g>,
  video: <g><rect x="4" y="4" width="56" height="32" rx="4" fill={C} opacity=".25" /><polygon points="27,12 27,28 41,20" fill={A} /></g>,
  foto: <g><rect x="4" y="4" width="56" height="32" rx="3" fill={C} opacity=".25" /><circle cx="18" cy="14" r="4" fill={A} /><polygon points="8,34 26,18 38,28 46,22 58,34" fill={A} opacity=".8" /></g>,
};

export function BlockIcon({ icone }: { icone: Icone }) {
  return <svg className="bs-icon" viewBox="0 0 64 40" width="64" height="40" aria-hidden="true">{DESENHOS[icone]}</svg>;
}
