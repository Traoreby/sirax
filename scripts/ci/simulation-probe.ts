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
  const url = await new Response(Deno.stdin.readable).text();
  const connection = connectHosted(url, 'sirax_sim_hosted_' + role);
  try {
    await connection.as(permissions[role as keyof typeof permissions], true).query('select 1');
  } finally {
    await connection.close();
  }
  console.log('ok');
} catch (error) {
  const code = (error as { code?: unknown })?.code;
  if (code === 'CONNECT_TIMEOUT') console.log('TIMEOUT');
  else console.log(typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code) ? code : 'PROBE_FAILED');
  Deno.exit(1);
}
