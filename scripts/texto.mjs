// Hífen suave e caracteres de largura zero partem palavras ("tí\\u00adtulo" virava "tulo" nos blocos).
export const semInvisiveis = (s = '') => String(s).replace(/&(shy|#173|#xad);|[\u00AD\u200B-\u200D\u2060\uFEFF]/gi, '');
