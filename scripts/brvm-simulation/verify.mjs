import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../../', import.meta.url));
const temp = await mkdtemp(resolve(tmpdir(), 'sirax-simulation-'));
const runtime = process.env.SIRAX_SIMULATION_PGLITE ??
  resolve(root, '.preview/brvm-postgres/node_modules/@electric-sql/pglite/dist/index.js');
const { PGlite } = await import(pathToFileURL(resolve(runtime)));
const database = resolve(temp, 'db');
let db = new PGlite(database);

try {
  const sql = await readFile(resolve(root, 'supabase/brvm-simulation/001_local_market.sql'), 'utf8');
  await db.exec(sql);
  await db.exec(sql);
  const { outputFiles } = await build({
    stdin: { contents: "export * from './scripts/brvm-simulation/store.ts'; export * from './src/core/marketSimulation.ts';", resolveDir: root },
    bundle: true, write: false, format:'esm', platform:'node'
  });
  const { simulationStore, marketOpen, nextMarketTime, historyComplete, generateTick, startSimulation, tickMs } =
    await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
  const monday = Date.parse('2026-12-07T09:00:00Z');
  const fridayClose = Date.parse('2026-12-04T15:00:00Z');
  const initial = startSimulation(['SNTS', 'TEST']);
  assert.equal(nextMarketTime(fridayClose), monday);
  assert.equal(marketOpen(fridayClose), false);
  assert.equal(marketOpen(monday), true);
  assert.deepEqual(generateTick(initial, monday), generateTick(initial, monday));
  assert.deepEqual(initial.quotes.map(quote => quote.symbol), ['SNTS', 'TEST']);
  let computed = initial;
  const sonatelPrices = new Set();
  for (let i = 0; i < 72; i++) {
    const result = generateTick(computed, monday + i * tickMs);
    for (const quote of result.tick.quotes) {
      assert.ok(quote.price > 0 && Math.abs(quote.price / result.state.previousClose[quote.symbol] - 1) <= 0.08);
    }
    sonatelPrices.add(result.tick.quotes[0].price);
    computed = result.state;
  }
  assert.ok(sonatelPrices.size > 1);
  assert.equal(historyComplete(['2026-12-04','2026-12-07'], 2, '2026-12-07'), true);
  assert.equal(historyComplete(['2026-12-04','2026-12-08'], 2), false);
  assert.equal(historyComplete(['2026-12-04','2026-12-07'], 2, '2026-12-08'), false);

  let store = simulationStore(db);
  await store.initialize(monday);
  const seeded = await store.read('SNTS');
  assert.equal(seeded.history.length, 30);
  assert.equal(seeded.open, false);
  assert.equal(await store.advance(monday - 1, false), fridayClose);
  await Promise.all([store.advance(monday, false), store.advance(monday, false)]);
  const current = await store.read('SNTS');
  assert.equal(current.open, true);
  assert.equal(current.now, new Date(monday).toISOString());
  assert.equal(current.history.length, 30);
  assert.equal(current.equities[0].volume, current.equities[0].liquidity);
  assert.equal(current.equities[0].close, current.equities[0].open);
  const previousComposite = seeded.composite;
  assert.equal(current.composite, Math.round(previousComposite *
    current.equities[0].close / seeded.equities[0].close * 100) / 100);
  assert.deepEqual((await store.read()).equities, current.equities);
  await db.close();

  db = new PGlite(database);
  store = simulationStore(db);
  await store.initialize(monday + 1000);
  await assert.rejects(simulationStore(db, { seed:'sirax-pedagogy-v1', volatilityBps:200, limitBps:800 }).initialize(monday),
    /settings differ/);
  assert.deepEqual(await store.read('SNTS'), current);
  assert.equal(await store.advance(monday, true), monday + tickMs);
  const closedAt = monday + 6 * 60 * 60_000;
  assert.equal(await store.advance(closedAt, false), closedAt);
  const closed = await store.read('SNTS');
  assert.equal(closed.open, false);
  assert.equal(closed.history.length, 31);
  assert.equal(closed.quotesAt, new Date(closedAt - tickMs).toISOString());
  assert.deepEqual(closed.equities.map(({ high, low, close, open }) => high >= Math.max(close, open) && low <= Math.min(close, open)), [true]);
  const [totals] = (await db.query(`
    select count(*)::int as count, sum(liquidity)::int as volume from sirax_brvm_simulation.quotes
    where (at at time zone 'UTC')::date = '2026-12-07'`
  )).rows;
  assert.equal(totals.count, 72);
  assert.equal(totals.volume, closed.equities[0].volume);
  assert.equal(await store.advance(closedAt + 1000, false), closedAt);
  assert.deepEqual(await store.read('SNTS'), closed);
  await db.exec('create role local_reader; set role local_reader');
  await assert.rejects(db.query('select * from sirax_brvm_simulation.quotes'), {code:'42501'});
  await db.exec('reset role');
  console.log('Recette PostgreSQL : horloges, rejeu concurrent, 72 créneaux, liquidité, Composite, historique et persistance vérifiés.');
} finally {
  await db.close();
  await rm(temp, { recursive: true, force: true });
}
