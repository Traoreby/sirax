import { connectHosted } from '../../supabase/brvm-simulation/integration/database.ts';

const permissions = {
  client: 'sirax_sim_orders_gateway',
  reader: 'sirax_sim_market_reader',
  admin: 'sirax_sim_admin_gateway',
  worker: 'sirax_sim_orders_worker'
} as const;

const [role] = Deno.args;
if (!Object.hasOwn(permissions, role)) Deno.exit(2);

try {
  const {url, ca} = JSON.parse(await new Response(Deno.stdin.readable).text());
  if (typeof ca !== 'string' || !ca.startsWith('-----BEGIN CERTIFICATE-----')) throw Error('Missing CA');
  const connection = connectHosted(url, 'sirax_sim_hosted_' + role, ca);
  try {
    await connection.as(permissions[role as keyof typeof permissions], true).query('select 1');
  } finally {
    await connection.close();
  }
  console.log('ok');
} catch (error) {
  const {code, name} = (error ?? {}) as { code?: string; name?: string };
  if (name === 'NotCapable' || code === 'EPERM' || code === 'EACCES') console.log('NET_PERMISSION');
  else if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') console.log('DNS');
  else if (code === 'CONNECT_TIMEOUT' || code === 'ETIMEDOUT') console.log('TIMEOUT');
  else if (code && /^(?:(?:ERR_TLS_|ERR_SSL_|ERR_OSSL_|CERT_|UNABLE_TO_|DEPTH_ZERO_|SELF_SIGNED_)[A-Z0-9_]{1,64}|INVALID_CA)$/.test(code)) console.log('TLS/' + code);
  else if (code && /^[0-9A-Z]{5}$/.test(code)) console.log(code);
  else if (name === 'AggregateError' || code === 'CONNECTION_CLOSED' || code === 'CONNECTION_DESTROYED' || code?.startsWith('ECONN') || code === 'ENETUNREACH' || code === 'EHOSTUNREACH') console.log('NETWORK');
  else console.log('PROBE_INTERNAL');
  Deno.exit(1);
}
