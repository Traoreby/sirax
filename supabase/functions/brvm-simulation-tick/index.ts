import { timingSafeEqual } from 'node:crypto';
import { environment, handler, RequestError } from '../_shared/requests.ts';
import { verifySimulationProject } from '../_shared/simulation-hosted.ts';
import { connectHosted } from '../../brvm-simulation/integration/database.ts';
import { simulationStore } from '../../brvm-simulation/integration/store.ts';

verifySimulationProject();
const db = connectHosted(environment('SIRAX_SIMULATION_WORKER_DATABASE_URL'), 'sirax_sim_hosted_worker').as('sirax_sim_orders_worker');
const store = simulationStore(db, undefined, true, true, false, true);
const encoder = new TextEncoder();
const secret = encoder.encode(environment('SIRAX_SIMULATION_CRON_SECRET'));
if (secret.length !== 64) throw new Error('Invalid scheduler secret length.');

Deno.serve(handler(async request => {
  const provided = encoder.encode(request.headers.get('x-sirax-scheduler') ?? '');
  if (provided.length !== secret.length || !timingSafeEqual(provided, secret)) throw new RequestError(401, 'auth_required');
  const now = Date.now();
  await store.initialize(now, true);
  const at = await store.advance(now, false, true);
  const { rows: [status] } = await db.query<{tradable: number; paused: boolean}>(
    'select (select count(*)::int from sirax_brvm_simulation.universe_at($1)) as tradable, paused from sirax_brvm_simulation.engine_settings where id=1',
    [new Date(at)]);
  console.info(JSON.stringify({ event: 'simulation_tick', at: new Date(at).toISOString(), ...status }));
  return { body: { kind: 'simulation', at: new Date(at).toISOString(), ...status } };
}, false));
