import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../../supabase/', import.meta.url);
const read = name => readFile(new URL(name, root), 'utf8').then(text => text.replaceAll('\r\n', '\n'));
const versions = [
  ['20261211160453_simulation_issuer_catalogue', 'brvm-data-pilot/002_issuer_catalogue'],
  ['20261211160454_simulation_market', 'brvm-simulation/001_local_market'],
  ['20261211160456_simulation_orders', 'brvm-simulation/002_virtual_orders'],
  ['20261211160458_simulation_valuations', 'brvm-simulation/003_portfolio_valuations'],
  ['20261211160459_simulation_admin', 'brvm-simulation/004_simulation_admin'],
  ['20261211160501_simulation_roles', 'brvm-simulation/005_local_integration'],
  ['20261211160503_simulation_universe', 'brvm-simulation/006_instrument_universe'],
  ['20261211160504_simulation_order_review', 'brvm-simulation/007_order_review'],
  ['20261211160506_simulation_hosted', 'brvm-simulation/008_hosted'],
  ['20261222191000_simulation_account_history', 'brvm-simulation/009_account_history']
];

const catalogue = JSON.parse(await read('brvm-data-pilot/fixtures/catalogue-2026-12-09.json'));
const listed = catalogue.records.filter(row => row.status === 'listed');
const suspended = catalogue.records.filter(row => row.status === 'suspended').map(row => row.symbol).sort().join(',');
if (catalogue.records.length !== 48 || listed.length !== 46 || suspended !== 'SEMC,SICC' ||
    new Set(catalogue.records.map(row => row.symbol)).size !== 48) throw Error('Unexpected simulation baseline');
const baseline = catalogue.records.map(({symbol,name,country,sector,segment,status,aliases,overview,detailSource,listingDate}) =>
  ({id: symbol,symbol,name,country,sector,segment,status,aliases: aliases ?? [],overview,detailSource,listingDate,
    source: catalogue.source,observedOn: catalogue.observedOn}));

for (const [file, source] of versions) {
  let sql = (await read(source + '.sql')).replace(/^--[^\n]*\n/, '');
  if (file.endsWith('_orders') || file.endsWith('_valuations')) {
    sql = sql.replace('begin;', "begin;\nset local lock_timeout='5s';");
  }
  if (file.endsWith('_valuations')) {
    sql = sql.replace('set local role sirax_wallet_api;', 'grant create on schema public to sirax_wallet_api;\nset local role sirax_wallet_api;');
    sql = sql.replace('create function sirax_brvm_simulation.fund_portfolio(', `
alter function public.sirax_wallet_fund(uuid,text,uuid,text) set schema sirax_brvm_simulation;
revoke execute on function sirax_brvm_simulation.sirax_wallet_fund(uuid,text,uuid,text) from public,anon,authenticated,service_role;
create function sirax_brvm_simulation.fund_portfolio(`);
    sql = sql.replaceAll('public.sirax_wallet_fund(p_user,p_action,p_id,p_amount)', 'sirax_brvm_simulation.sirax_wallet_fund(p_user,p_action,p_id,p_amount)');
    sql = sql.replace('select * into strict c from sirax_brvm_simulation.clock where id=1 for update;', `
  perform pg_advisory_xact_lock(4984854,1);
  select * into c from sirax_brvm_simulation.clock where id=1 for update;
  -- The legacy endpoint remains usable between migration and clock initialization.
  if not found then return sirax_brvm_simulation.sirax_wallet_fund(p_user,p_action,p_id,p_amount); end if;`);
    sql = sql.replace('create function sirax_brvm_simulation.capture_close(', () => `
create function public.sirax_wallet_fund(p_user_id uuid,p_action text,p_id uuid,p_amount text)
returns jsonb language sql security definer set search_path=pg_catalog as $$
  select sirax_brvm_simulation.fund_portfolio(p_user_id,p_action,p_id,p_amount)
$$;
revoke execute on function public.sirax_wallet_fund(uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.sirax_wallet_fund(uuid,text,uuid,text) to service_role;

create function sirax_brvm_simulation.capture_close(`);
    sql = sql.replace('commit;', 'revoke create on schema public from sirax_wallet_api;\ncommit;');
  }
  if (file.endsWith('_universe')) {
    const json = JSON.stringify(baseline);
    if (json.includes('$catalogue$')) throw Error('Invalid catalogue delimiter');
    sql = sql.replaceAll('sirax_brvm_catalogue.current_entries()', 'sirax_brvm_simulation.training_issuers()');
    sql = sql.replace('begin;', () => `begin;
-- Source-dated issuer facts for the pedagogical market only. No official prices.
create table sirax_brvm_simulation.training_catalogue (
  symbol text primary key, data jsonb not null check(data->>'symbol'=symbol)
);
alter table sirax_brvm_simulation.training_catalogue enable row level security;
alter table sirax_brvm_simulation.training_catalogue force row level security;
revoke all on sirax_brvm_simulation.training_catalogue from public,anon,authenticated,service_role;
create policy training_catalogue_owner on sirax_brvm_simulation.training_catalogue to current_user using (true);
insert into sirax_brvm_simulation.training_catalogue
  select d->>'symbol',d from jsonb_array_elements($catalogue$${json}$catalogue$::jsonb) d;
create function sirax_brvm_simulation.training_issuers()
returns table(symbol text,data jsonb) language sql stable security definer set search_path=pg_catalog as $$
  select symbol,data from sirax_brvm_simulation.training_catalogue order by symbol
$$;
revoke execute on function sirax_brvm_simulation.training_issuers() from public,anon,authenticated,service_role;
grant execute on function sirax_brvm_simulation.training_issuers() to sirax_brvm_admin_api,sirax_sim_market_reader;`);
    sql = sql.replace("insert into sirax_brvm_simulation.instruments values ('SNTS',true,'-infinity');",
      "insert into sirax_brvm_simulation.instruments(symbol,enabled,starts_on)\n  select symbol,true,'-infinity' from sirax_brvm_simulation.training_issuers() where data->>'status'='listed';");
  }
  const result = '-- Generated by scripts/ci/simulation-migrations.mjs from ' + source + '.sql\n' + sql;
  const target = 'migrations/' + file + '.sql';
  if (process.argv.includes('--write')) await writeFile(new URL(target, root), result);
  else if (await read(target) !== result) throw Error('Production migration drift: ' + target);
}
console.log('Verified ' + versions.length + ' ordered simulation migrations.');
