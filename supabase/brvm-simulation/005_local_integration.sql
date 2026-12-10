-- Candidate only. Keep outside the automatic migration directory.
begin;

create role sirax_sim_market_reader nologin noinherit;
grant sirax_sim_market_reader to current_user with set true, inherit false;
grant usage on schema sirax_brvm_simulation to sirax_sim_market_reader;
grant select on sirax_brvm_simulation.clock, sirax_brvm_simulation.ticks,
  sirax_brvm_simulation.quotes, sirax_brvm_simulation.consumption,
  sirax_brvm_simulation.engine_settings to sirax_sim_market_reader;

create policy integration_market_read_clock on sirax_brvm_simulation.clock for select to sirax_sim_market_reader using (true);
create policy integration_market_read_ticks on sirax_brvm_simulation.ticks for select to sirax_sim_market_reader using (true);
create policy integration_market_read_quotes on sirax_brvm_simulation.quotes for select to sirax_sim_market_reader using (true);
create policy integration_market_read_consumption on sirax_brvm_simulation.consumption for select to sirax_sim_market_reader using (true);
create policy integration_market_read_settings on sirax_brvm_simulation.engine_settings for select to sirax_sim_market_reader using (true);

grant select, insert, update (at, state, slot_minutes) on sirax_brvm_simulation.clock to sirax_sim_orders_worker;
grant select, insert, update (expected_slots) on sirax_brvm_simulation.ticks to sirax_sim_orders_worker;
grant insert on sirax_brvm_simulation.quotes to sirax_sim_orders_worker;
grant select, update (resume_pending, volatility, next_minutes, next_volatility)
  on sirax_brvm_simulation.engine_settings to sirax_sim_orders_worker;

create policy integration_worker_clock on sirax_brvm_simulation.clock to sirax_sim_orders_worker using (true);
create policy integration_worker_ticks on sirax_brvm_simulation.ticks to sirax_sim_orders_worker using (true);
create policy integration_worker_quotes on sirax_brvm_simulation.quotes for insert to sirax_sim_orders_worker with check (true);
create policy integration_worker_settings on sirax_brvm_simulation.engine_settings to sirax_sim_orders_worker using (true);

insert into sirax_brvm_simulation.engine_settings(id,volatility) values (1,100) on conflict (id) do nothing;

grant execute on function public.sirax_wallet_read(uuid,uuid) to sirax_sim_orders_gateway;

commit;
