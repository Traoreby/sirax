import { environment, handler } from '../_shared/requests.ts';
import { simulationProject, simulationPublicKey, simulationSite, verifySimulationProject } from '../_shared/simulation-hosted.ts';
import { simulationIdentity } from '../../brvm-simulation/integration/identity.ts';
import { simulationCommand } from '../../brvm-simulation/integration/command.ts';
import { connectHosted } from '../../brvm-simulation/integration/database.ts';
import { simulationStore } from '../../brvm-simulation/integration/store.ts';

verifySimulationProject();
const connect = (kind: string) => connectHosted(environment('SIRAX_SIMULATION_' + kind.toUpperCase() + '_DATABASE_URL'),
  'sirax_sim_hosted_' + kind);
const gateway = connect('client').as('sirax_sim_orders_gateway');
const administration = connect('admin').as('sirax_sim_admin_gateway');
const reader = simulationStore(connect('reader').as('sirax_sim_market_reader', true), undefined, true, true, false, true);

const run = handler(simulationCommand({
  identify: simulationIdentity(simulationProject, simulationPublicKey(), gateway),
  enforceWallClock: true,
  readMarket: symbol => reader.read(symbol, true),
  async wallet(statement, params) { return (await gateway.query<{result: unknown}>(statement, params)).rows[0].result; },
  async admin(statement, params) { return (await administration.query<{result: unknown}>(statement, params)).rows[0].result; }
}));

Deno.serve(request => {
  const origin = request.headers.get('origin');
  if (origin && origin !== simulationSite) return new Response(null, { status: 403, headers: { vary: 'Origin' } });
  return run(request);
});
