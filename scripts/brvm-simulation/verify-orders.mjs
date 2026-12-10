import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { gateway, installOrders, seedWallet } from './orders-local.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const { PGlite } = await import(pathToFileURL(resolve(process.env.SIRAX_SIMULATION_PGLITE ??
  resolve(root,'.preview/brvm-postgres/node_modules/@electric-sql/pglite/dist/index.js'))));
const db = new PGlite();
const alpha = '10000000-0000-0000-0000-000000000001';
const beta = '10000000-0000-0000-0000-000000000002';
const id = n => '20000000-0000-0000-0000-' + String(n).padStart(12,'0');
const start = '2026-12-07T09:00:00Z';
const date = '2026-12-07';
const snapshot = user => gateway(db, 'select sirax_brvm_simulation.order_snapshot($1,null) as result', [user]);
const place = (user,n,side,kind,qty,limit = null) => gateway(db,
  "select sirax_brvm_simulation.place_order($1,$2,'SNTS',$3,$4,$5,$6,false) as result", [user,id(n),side,kind,qty,limit]);
const cancel = (user,n) => gateway(db, 'select sirax_brvm_simulation.cancel_order($1,$2) as result', [user,id(n)]);
const legacy = async user => (await db.query('select public.sirax_wallet_read($1,null) as result', [user])).rows[0].result;

async function tick(at, price, liquidity) {
  return db.transaction(async tx => {
    await tx.query('select at from sirax_brvm_simulation.clock where id=1 for update');
    if (price !== null) {
      await tx.query('insert into sirax_brvm_simulation.ticks values ($1,$2,10000)', [at,date]);
      await tx.query("insert into sirax_brvm_simulation.quotes values ($1,'SNTS',$2,$3)", [at,price,liquidity]);
    }
    await tx.exec('set local role sirax_sim_orders_worker');
    await tx.query('select sirax_brvm_simulation.settle_slot($1)', [at]);
    await tx.exec('reset role');
    await tx.query('update sirax_brvm_simulation.clock set at=$1 where id=1', [at]);
  });
}

try {
  await db.exec(await readFile(resolve(root,'supabase/brvm-simulation/001_local_market.sql'),'utf8'));
  await installOrders(db,root);
  await seedWallet(db,alpha);
  await seedWallet(db,beta);
  await db.query("insert into sirax_brvm_simulation.clock values (1,'2026-12-04T15:00Z','{}','{}')");
  assert.equal((await place(alpha,1,'buy','market',1)).terminal_reason,'session_closed');
  await tick(start,1000,5);
  const [a,b] = await Promise.all([place(alpha,2,'buy','market',7),place(beta,3,'buy','market',1)]);
  assert.equal(a.status,'partial');
  assert.equal(a.filled,5);
  assert.equal(a.terminal_reason,'liquidity_remainder');
  assert.equal(b.terminal_reason,'no_liquidity');
  assert.deepEqual(await place(alpha,2,'buy','market',7),a);
  await assert.rejects(place(alpha,2,'buy','market',6), {code:'PT409'});
  await assert.rejects(cancel(beta,2), {code:'PT404'});
  assert.equal((await snapshot(beta)).balance,'100000');
  assert.equal((await snapshot(beta)).orders.some(order => order.id===id(2)),false);
  assert.deepEqual((await snapshot(alpha)).positions,[{symbol:'SNTS',quantity:'5',available:'5',cost:'5010',pru:'1002.00'}]);
  assert.equal((await legacy(alpha)).balance,'94990');
  assert.deepEqual((await legacy(alpha)).operations.map(operation=>operation.kind),['initial']);

  assert.equal((await place(alpha,4,'buy','limit',2,501)).status,'pending');
  assert.equal((await snapshot(alpha)).reserved,'1005');
  await tick('2026-12-07T09:05:00Z',502,2);
  assert.equal((await snapshot(alpha)).orders[0].filled,0);
  await tick('2026-12-07T09:10:00Z',501,1);
  assert.equal((await snapshot(alpha)).reserved,'502');
  await tick('2026-12-07T09:15:00Z',501,1);
  const current = await snapshot(alpha);
  assert.deepEqual(current.orders[0].executions.map(execution=>[execution.price,execution.fee]), [['501','2'],['501','1']]);
  assert.equal(current.reserved,'0');
  assert.equal(current.positions[0].cost,'6015');
  assert.equal(current.positions[0].quantity,'7');
  assert.equal((await place(alpha,5,'sell','limit',7,1000)).status,'pending');
  assert.equal((await snapshot(alpha)).positions[0].available,'0');
  assert.equal((await place(alpha,6,'sell','market',1)).terminal_reason,'insufficient_units');
  assert.equal((await cancel(alpha,5)).status,'cancelled');
  assert.equal((await snapshot(alpha)).positions[0].available,'7');

  await tick('2026-12-07T09:20:00Z',2000,20);
  await db.exec(`
    create function auth.test_rollback() returns trigger language plpgsql as
    'begin if new.kind=\'\'sell\'\' then raise exception \'\'fault\'\'; end if; return new; end';
    create trigger force_failure before insert on sirax_private.virtual_wallet_operations
      for each row execute function auth.test_rollback();
  `);
  const beforeFault = await snapshot(alpha);
  await assert.rejects(place(alpha,7,'sell','market',7), {code:'P0001'});
  assert.deepEqual(await snapshot(alpha), beforeFault);
  assert.deepEqual((await db.query("select used from sirax_brvm_simulation.consumption where at='2026-12-07T09:20:00Z'")).rows,[]);
  await db.exec('drop trigger force_failure on sirax_private.virtual_wallet_operations');
  await place(alpha,7,'sell','market',7);
  const sold = await snapshot(alpha);
  assert.equal(sold.orders[0].executions[0].cost_released,'6015');
  assert.equal(sold.orders[0].executions[0].cash_delta,'13972');
  assert.equal(sold.positions.length,0);
  assert.equal(sold.balance,'107957');

  await place(alpha,8,'buy','limit',2,1200);
  await tick('2026-12-07T09:25:00Z',1200,1);
  await tick('2026-12-07T15:00:00Z',null,0);
  const closed = await snapshot(alpha);
  assert.equal(closed.orders[0].status,'partial');
  assert.equal(closed.orders[0].terminal_reason,'session_ended');
  assert.equal(closed.reserved,'0');
  assert.equal((await legacy(alpha)).deposits,'0');
  const count = (await db.query("select count(*)::int as total from sirax_private.virtual_wallet_operations where kind in ('buy','sell')")).rows[0].total;
  assert.equal(count,5);

  await db.exec('set role authenticated');
  await assert.rejects(db.query('select * from sirax_brvm_simulation.orders'),{code:'42501'});
  await assert.rejects(db.query('select sirax_brvm_simulation.order_snapshot($1,null)',[alpha]),{code:'42501'});
  await db.exec('reset role; set role sirax_sim_orders_gateway');
  await assert.rejects(db.query('select sirax_brvm_simulation.settle_slot($1)',[start]),{code:'42501'});
  await db.exec('reset role');
  console.log('Phase 2 SQL : isolation, prix du créneau, limites, frais cumulés, PRU, clôture, idempotence et rollback vérifiés.');
} catch (error) {
  console.error(error.message, error.code, error.detail);
  process.exitCode=1;
} finally {
  await db.close();
}
