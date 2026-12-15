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
  const summary = await reader.read(undefined, true, 'summary');
  const detail = await reader.read('SNTS', true, 'summary');
  const suspended = await reader.read('SICC', true, 'summary');
  const matches = (left: typeof market.equities, right: typeof market.equities) =>
    left.length === right.length && left.every(row => right.some(other =>
      other.symbol === row.symbol && other.close === row.close && other.volume === row.volume &&
      other.availableLiquidity === row.availableLiquidity && other.changePercent === row.changePercent));
  if (!matches(summary.equities, market.equities) || summary.catalogue?.length !== 48 ||
    !matches(detail.equities, market.equities.filter(row => row.symbol === 'SNTS')) ||
    detail.catalogue?.length !== 1 || detail.history.length || detail.compositeHistory.length ||
    suspended.equities.length || suspended.catalogue?.[0]?.status !== 'suspended') {
    throw Error('Split hosted market reads changed the quoted market or suspension.');
  }
} finally {
  await database.close();
}
