import { simulationIdentity } from './identity.ts';
import { environment, handler } from '../../functions/_shared/requests.ts';
import { simulationCommand } from './command.ts';
import { connectLocal } from './database.ts';
import { simulationStore } from './store.ts';
import type { SimulationTimings } from './store.ts';

const authOrigin = new URL(environment('SUPABASE_URL'));
const siteOrigin = new URL(environment('SIRAX_LOCAL_SIMULATION_ORIGIN'));
for (const origin of [authOrigin, siteOrigin]) {
  if (origin.hostname !== '127.0.0.1' || origin.protocol !== 'http:' || origin.href !== origin.origin + '/') {
    throw new Error('Simulation API is restricted to loopback recipe origins.');
  }
}
const db = connectLocal(environment('SIRAX_SIMULATION_DATABASE_URL'));
const reader = simulationStore(db.as('sirax_sim_market_reader', true), undefined, true, true, false, true);
const gateway = db.as('sirax_sim_orders_gateway');
const administration = db.as('sirax_brvm_admin_edge');
const command = simulationCommand({
  identify: simulationIdentity(authOrigin.origin, environment('SUPABASE_ANON_KEY'), gateway),
  enforceWallClock: Deno.env.get('SIRAX_SIMULATION_ACCELERATED') !== '1',
  async readMarket(symbol, view, timings) {
    const data = await reader.read(symbol, false, view, timings);
    return view === 'history' ? {history:data.history, compositeHistory:data.compositeHistory, historyThrough:data.historyThrough} : data;
  },
  async wallet(statement, params) { return (await gateway.query<{result: unknown}>(statement, params)).rows[0].result; },
  async admin(statement, params) { return (await administration.query<{result: unknown}>(statement, params)).rows[0].result; }
});
Deno.serve({ hostname: '127.0.0.1', port: Number(Deno.env.get('SIRAX_SIMULATION_API_PORT') ?? 54331) }, async request => {
  const origin = request.headers.get('origin');
  if (origin && origin !== siteOrigin.origin) return new Response(null, { status: 403, headers: { vary: 'Origin' } });
  const headers = new Headers(request.headers);
  headers.delete('origin');
  const timings: SimulationTimings = {};
  const result = await handler(input => command(input, timings))(new Request(request, { headers }));
  const responseHeaders = new Headers(result.headers);
  if (origin) {
    responseHeaders.set('access-control-allow-origin', siteOrigin.origin);
    responseHeaders.set('access-control-allow-methods', 'POST, OPTIONS');
    responseHeaders.set('access-control-allow-headers', 'authorization, apikey, content-type');
  }
  responseHeaders.set('server-timing',Object.entries(timings).map(([name,ms])=>`${name};dur=${ms.toFixed(1)}`).join(', '));
  return new Response(result.body, { status: result.status, headers: responseHeaders });
});
