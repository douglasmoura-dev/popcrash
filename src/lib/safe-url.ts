// URLs externas no servidor (ex.: medir capa no /admin): só https público, host resolvendo só para IP público,
// e redirecionamentos conferidos a cada salto. Mesma regra de scripts/safe-url.mjs.
import { lookup } from 'node:dns/promises';
import net from 'node:net';

export function isPublicHttps(url: string): boolean {
  try {
    const u = new URL(url);
    const h = u.hostname;
    return u.protocol === 'https:' && h.includes('.') && !/^[\d.]+$/.test(h) && !h.includes(':') &&
      !/(^|\.)(localhost|local|internal|lan)$/i.test(h);
  } catch { return false; }
}

const PRIVATE = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const) PRIVATE.addSubnet(a, p, 'ipv4');
for (const [a, p] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10]] as const) PRIVATE.addSubnet(a, p, 'ipv6');

function isPrivate({ address, family }: { address: string; family: number }): boolean {
  const mapped = family === 6 && address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return PRIVATE.check(mapped[1], 'ipv4');
  return PRIVATE.check(address, family === 6 ? 'ipv6' : 'ipv4');
}

export async function safeFetch(url: string, init: RequestInit = {}, hops = 3): Promise<Response> {
  if (!isPublicHttps(url)) throw new Error('URL não permitida');
  const addrs = await lookup(new URL(url).hostname, { all: true });
  if (!addrs.length || addrs.some(isPrivate)) throw new Error('host não público');
  const res = await fetch(url, { ...init, redirect: 'manual' });
  const next = res.headers.get('location');
  if (res.status >= 300 && res.status < 400 && next) {
    if (hops <= 0) throw new Error('redirecionamentos demais');
    return safeFetch(new URL(next, url).toString(), init, hops - 1);
  }
  return res;
}
