import { connectLocal } from '../../supabase/brvm-simulation/integration/database.ts';
import { simulationStore } from '../../supabase/brvm-simulation/integration/store.ts';

const url = Deno.env.get('SIRAX_SIMULATION_WORKER_DATABASE_URL');
if (!url) throw Error('A native test database is required.');
const database = connectLocal(url);
try {
  const store = simulationStore(database.as('sirax_sim_orders_worker'), undefined, true, true, false, true);
  const now = Date.parse('2026-12-10T09:25:00Z');
  await Promise.all([store.initialize(now, true), store.initialize(now, true)]);
  const repeated = await Promise.all([store.advance(now, false, true), store.advance(now, false, true)]);
  if (repeated.some(at => at !== now)) throw Error('The canonical clock diverged on repeated hosted scheduler calls.');
  const reader = simulationStore(database.as('sirax_sim_market_reader', true), undefined, true, true, false, true);
  const market = await reader.read(undefined, true);
  if (market.catalogue?.length !== 48 || market.equities.length !== 46 || market.quotesAt !== new Date(now).toISOString()) {
    throw Error('Unexpected hosted market snapshot.');
  }
} finally {
  await database.close();
}
