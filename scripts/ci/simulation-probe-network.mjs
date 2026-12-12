import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export async function probeNetworkPermission(host, port) {
  const addresses = await lookup(host, { all: true });
  if (!addresses.length) throw Error('No pooler address');
  const endpoints = addresses.map(({address}) => {
    const family = isIP(address);
    if (!family) throw Error('Invalid pooler address');
    return `${family === 6 ? `[${address}]` : address}:${port}`;
  });
  // Deno checks the name for DNS and the resolved IP for the socket opened by node:net.
  return '--allow-net=' + [host, ...new Set(endpoints)].join(',');
}
