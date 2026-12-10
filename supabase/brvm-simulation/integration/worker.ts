import { environment } from '../../functions/_shared/requests.ts';
import { connectLocal } from './database.ts';
import { simulationStore } from './store.ts';

const db = connectLocal(environment('SIRAX_SIMULATION_WORKER_DATABASE_URL'));
const store = simulationStore(db.as('sirax_sim_orders_worker'), undefined, true, true, false, true);
const accelerated = Deno.env.get('SIRAX_SIMULATION_ACCELERATED') === '1';
await store.initialize(Date.now());
while (true) {
  await store.advance(Date.now(), accelerated);
  await new Promise(resolve => setTimeout(resolve, 15_000));
}
