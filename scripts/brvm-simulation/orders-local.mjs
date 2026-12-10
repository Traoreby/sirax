import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export async function installOrders(db, root) {
  const result = await db.query("select to_regclass('sirax_brvm_simulation.orders') as installed");
  if (result.rows[0].installed) return;
  // Only used on a dedicated local database. These IDs never come from Supabase.
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin;
    create schema auth;
    create table auth.users (id uuid primary key);
  `);
  for (const path of [
    'supabase/migrations/20261203000000_private_requests.sql',
    'supabase/migrations/20261205195024_virtual_wallet.sql',
    'supabase/brvm-simulation/002_virtual_orders.sql'
  ]) {
    await db.exec(await readFile(resolve(root, path), 'utf8'));
  }
}

export async function seedWallet(db, user) {
  await db.query('insert into auth.users values ($1) on conflict do nothing', [user]);
  await db.query("select public.sirax_wallet_fund($1,'create',$1,'100000')", [user]);
}

export async function gateway(db, sql, params) {
  return db.transaction(async tx => {
    await tx.exec('set local role sirax_sim_orders_gateway');
    return (await tx.query(sql, params)).rows[0].result;
  });
}
