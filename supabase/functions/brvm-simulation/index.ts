import { environment, handler } from '../_shared/requests.ts';
import { simulationProject, simulationPublicKey, simulationSite, verifySimulationProject } from '../_shared/simulation-hosted.ts';
import { simulationIdentity } from '../../brvm-simulation/integration/identity.ts';
import { simulationCommand } from '../../brvm-simulation/integration/command.ts';
import type { SimulationTimings } from '../../brvm-simulation/integration/store.ts';
import { connectHosted } from '../../brvm-simulation/integration/database.ts';
import { simulationStore } from '../../brvm-simulation/integration/store.ts';

verifySimulationProject();
const connect = (kind: string) => connectHosted(environment('SIRAX_SIMULATION_' + kind.toUpperCase() + '_DATABASE_URL'),
  'sirax_sim_hosted_' + kind);
const gateway = connect('client').as('sirax_sim_orders_gateway');
const administration = connect('admin').as('sirax_sim_admin_gateway');
const reader = simulationStore(connect('reader').as('sirax_sim_market_reader', true), undefined, true, true, false, true);

const command = simulationCommand({
  identify: simulationIdentity(simulationProject, simulationPublicKey(), gateway),
  enforceWallClock: true,
  async readMarket(symbol, view, timings) {
    if (timings) timings[view === 'summary' ? 'summary' : view === 'history' ? 'history' : 'full'] = 1;
    const data = await reader.read(symbol, true, view, timings);
    return view === 'history' ? {history:data.history, compositeHistory:data.compositeHistory, historyThrough:data.historyThrough} : data;
  },
  async wallet(statement, params) { return (await gateway.query<{result: unknown}>(statement, params)).rows[0].result; },
  async admin(statement, params) { return (await administration.query<{result: unknown}>(statement, params)).rows[0].result; }
});

Deno.serve(async request => {
  const origin = request.headers.get('origin');
  if (origin && origin !== simulationSite) return new Response(null, { status: 403, headers: { vary: 'Origin' } });
  const timings: SimulationTimings = {};
  const start = performance.now();
  let commandFinished = start;
  const response = await handler(async input => {
    try { return await command(input, timings); }
    finally { commandFinished = performance.now(); }
  })(request);
  if (request.method === 'POST') {
    const finished = performance.now();
    console.info(JSON.stringify({event:'sirax_simulation_duration', id:crypto.randomUUID(), status:response.status,
      ...Object.fromEntries(Object.entries(timings).map(([name, ms]) => [name, Math.round(ms)])),
      responseMs:Math.round(finished - commandFinished), totalMs:Math.round(finished - start)}));
  }
  return response;
});
