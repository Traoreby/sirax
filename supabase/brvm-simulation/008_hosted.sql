-- Hosted-only roles and scheduling. Credentials are provisioned by the release workflow.
begin;
create role sirax_sim_admin_gateway nologin noinherit nobypassrls;
create role sirax_sim_hosted_client nologin noinherit nobypassrls connection limit 6;
create role sirax_sim_hosted_reader nologin noinherit nobypassrls connection limit 6;
create role sirax_sim_hosted_admin nologin noinherit nobypassrls connection limit 3;
create role sirax_sim_hosted_worker nologin noinherit nobypassrls connection limit 2;
grant sirax_sim_orders_gateway to sirax_sim_hosted_client with set true, inherit false;
grant sirax_sim_market_reader to sirax_sim_hosted_reader with set true, inherit false;
grant sirax_sim_admin_gateway to sirax_sim_hosted_admin with set true, inherit false;
grant sirax_sim_orders_worker to sirax_sim_hosted_worker with set true, inherit false;

grant usage on schema sirax_brvm_simulation to sirax_sim_admin_gateway;
grant execute on function sirax_brvm_simulation.admin_engine(uuid,uuid,text,text,integer,integer),
  sirax_brvm_simulation.admin_instruments(uuid,uuid,text,text,text) to sirax_sim_admin_gateway;

alter table sirax_brvm_simulation.clock force row level security;
alter table sirax_brvm_simulation.ticks force row level security;
alter table sirax_brvm_simulation.quotes force row level security;
alter table sirax_brvm_simulation.instruments force row level security;
alter table sirax_brvm_simulation.instrument_events force row level security;
create policy hosted_instruments_owner on sirax_brvm_simulation.instruments to sirax_brvm_admin_api using(true);
create policy hosted_instrument_events_owner on sirax_brvm_simulation.instrument_events to sirax_brvm_admin_api using(true);
create index quotes_by_symbol_at on sirax_brvm_simulation.quotes(symbol,at);
create index ticks_by_session on sirax_brvm_simulation.ticks(session_date,at);
commit;
