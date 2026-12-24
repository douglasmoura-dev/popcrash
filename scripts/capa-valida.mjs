// URL aceita pelo `posts-admin capa`: https, sem credenciais, sem espaço, até 500 caracteres.
export function capaValida(url) {
  if (typeof url !== 'string' || url.length > 500 || /\s/.test(url)) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password && Boolean(u.hostname.includes('.'));
  } catch { return false; }
}
