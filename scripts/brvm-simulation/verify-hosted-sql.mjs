import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function verifyHostedSql({psql,repo,port}) {
  const folder = join(repo,'supabase/migrations');
  await psql(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key, email_confirmed_at timestamptz, deleted_at timestamptz,
      banned_until timestamptz, is_anonymous boolean default false);
    create table auth.sessions(id uuid primary key, user_id uuid, aal text, factor_id uuid, not_after timestamptz,
      created_at timestamptz default now());
    create table auth.mfa_factors(id uuid primary key, user_id uuid, status text, factor_type text);
  `);
  const user = randomUUID(), other = randomUUID(), initial = randomUUID(), beforeClock = randomUUID(), deposit = randomUUID();
  for (const file of (await readdir(folder)).sort()) {
    await psql(await readFile(join(folder,file),'utf8'));
    if (file.endsWith('_virtual_wallet.sql')) {
      await psql(`insert into auth.users values ('${user}',now()),('${other}',now());
        select public.sirax_wallet_fund('${user}','create','${initial}','100000');`);
    }
  }
  assert.equal(await psql(`
    select count(*) from sirax_brvm_simulation.training_catalogue;
    select count(*) from sirax_brvm_simulation.universe_at(now());
    select count(*) from sirax_brvm_catalogue.current_entries();
    select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='sirax_brvm_simulation' and c.relkind='r' and not c.relforcerowsecurity;
  `).then(value => value.replaceAll('\r\n','\n')),'48\n46\n0\n0');
  assert.equal(await psql(`set role service_role;
    select public.sirax_wallet_fund('${user}','deposit','${beforeClock}','1000')->>'balance';`),'101000');

  await psql('grant sirax_sim_orders_worker,sirax_sim_market_reader to postgres with set true, inherit false;');
  execFileSync('deno',['run','--node-modules-dir=none','--frozen','--allow-env',
    '--allow-net=127.0.0.1','scripts/brvm-simulation/verify-hosted-worker.ts'], {
    cwd:repo, timeout:60000, stdio:'inherit',env:{...process.env,
      SIRAX_SIMULATION_WORKER_DATABASE_URL:'postgres://postgres@127.0.0.1:'+port+'/sirax_sim_recipe_acceptance'}
  });
  const fund = () => psql(`set role service_role;
    select public.sirax_wallet_fund('${user}','deposit','${deposit}','2000')->>'balance';`);
  assert.deepEqual(await Promise.all([fund(),fund()]),['103000','103000']);
  assert.equal(await psql(`
    select count(*) from sirax_private.virtual_wallet_operations where user_id='${user}';
    select string_agg(kind||':'||cash,',' order by id) from sirax_brvm_simulation.valuations where user_id='${user}';
  `).then(value => value.replaceAll('\r\n','\n')),'3\nanchor:101000,before_deposit:101000,after_deposit:103000');
  await assert.rejects(psql(`set role service_role;
    select sirax_brvm_simulation.sirax_wallet_fund('${user}','deposit','${deposit}','2000');`),/permission denied/);
  await assert.rejects(psql("set session authorization sirax_sim_hosted_client; set role sirax_sim_orders_worker;"), /permission denied/);
  await assert.rejects(psql("set session authorization sirax_sim_hosted_reader; set role sirax_sim_orders_gateway;"), /permission denied/);
  await assert.rejects(psql("set session authorization sirax_sim_hosted_worker; set role sirax_sim_admin_gateway;"), /permission denied/);
  assert.equal(await psql(`set session authorization sirax_sim_hosted_reader; set role sirax_sim_market_reader;
    select count(*) from sirax_brvm_simulation.training_issuers();`),'48');
  assert.equal(await psql(`set session authorization sirax_sim_hosted_client; set role sirax_sim_orders_gateway;
    select jsonb_array_length(sirax_brvm_simulation.cash_statement_page('${user}',null,null,null,null,null,null,null)->'rows');`),'3');
  for (const role of ['anon','authenticated','service_role','sirax_sim_market_reader']) {
    await assert.rejects(psql(`set role ${role};
      select sirax_brvm_simulation.cash_statement_page('${user}',null,null,null,null,null,null,null);`),/permission denied/);
  }
  console.log('Migrations de livraison, 48/46, portefeuille historique, apports concurrents, RLS forcée et rôles vérifiés.');
}
