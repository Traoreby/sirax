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
  const readOnly = database.as('sirax_sim_market_reader', true);
  const { rows: [settings] } = await readOnly.query<{jit: string; deadline: string; read_only: string}>(
    "select current_setting('jit') as jit, current_setting('statement_timeout') as deadline, current_setting('transaction_read_only') as read_only");
  if (settings?.jit !== 'off' || settings.deadline !== '3500ms' || settings.read_only !== 'on') {
    throw Error('Market reads must use a read-only transaction with a bounded SQL deadline and JIT disabled.');
  }
  const reader = simulationStore(readOnly, undefined, true, true, false, true);
  async function read(symbol?: string, view?: 'summary') {
    try { return await reader.read(symbol, true, view); }
    catch (cause) { throw new Error(`Hosted market read failed (${view ?? 'full'}, ${symbol ?? 'all titles'}).`, {cause}); }
  }
  const market = await read();
  if (market.catalogue?.length !== 48 || market.equities.length !== 46 || market.quotesAt !== new Date(now).toISOString()) {
    throw Error('Unexpected hosted market snapshot.');
  }
  const summary = await read(undefined, 'summary');
  const detail = await read('SNTS', 'summary');
  const suspended = await read('SICC', 'summary');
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
