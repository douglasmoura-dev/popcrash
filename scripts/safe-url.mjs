// URLs externas: só https público, e o host tem que resolver só para IP público (evita SSRF para rede interna).
import { lookup } from 'node:dns/promises';
import net from 'node:net';

export const isPublicHttps = (url) => {
  try {
    const u = new URL(url);
    const h = u.hostname;
    return u.protocol === 'https:' && h.includes('.') && !/^[\d.]+$/.test(h) && !h.includes(':') &&
      !/(^|\.)(localhost|local|internal|lan)$/i.test(h);
  } catch { return false; }
};

// Confere na hora do fetch que o host resolve só para IP público (evita DNS apontando para rede interna).
const PRIVATE = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 4], ['240.0.0.0', 4]]) PRIVATE.addSubnet(a, p, 'ipv4');
// Não pôr ::ffff:0:0/96 aqui: o BlockList do Node casa todo IPv4 com essa faixa e bloquearia qualquer host.
for (const [a, p] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10]]) PRIVATE.addSubnet(a, p, 'ipv6');

// IPv6 que embute IPv4 (::ffff:10.0.0.1) é conferido como IPv4.
function isPrivate({ address, family }) {
  const mapped = family === 6 && address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return PRIVATE.check(mapped[1], 'ipv4');
  return PRIVATE.check(address, family === 6 ? 'ipv6' : 'ipv4');
}

export async function assertPublicHost(url) {
  const addrs = await lookup(new URL(url).hostname, { all: true });
  if (!addrs.length || addrs.some(isPrivate)) {
    throw new Error('host resolve para IP não público');
  }
}

