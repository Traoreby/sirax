-- Candidate. Requires 002_issuer_catalogue.sql and simulation candidates 001–005.
begin;
grant create on schema sirax_brvm_simulation to sirax_brvm_admin_api, sirax_wallet_api;
set local role sirax_brvm_admin_api;
create table sirax_brvm_simulation.instruments (
  symbol text primary key check (symbol ~ '^[A-Z0-9]{1,16}$'),
  enabled boolean not null,
  starts_on date not null,
  check (symbol <> 'SNTS' or (enabled and starts_on='-infinity'::date))
);
create table sirax_brvm_simulation.instrument_events (
  id bigint generated always as identity primary key, symbol text not null references sirax_brvm_simulation.instruments,
  actor uuid not null, enabled boolean not null, starts_on date not null,
  at timestamptz not null default statement_timestamp(), reason text not null
);
alter table sirax_brvm_simulation.instruments enable row level security;
alter table sirax_brvm_simulation.instrument_events enable row level security;
insert into sirax_brvm_simulation.instruments values ('SNTS',true,'-infinity');

create function sirax_brvm_simulation.universe_at(p_at timestamptz)
returns table(symbol text,name text)
language sql stable security definer set search_path=pg_catalog as $$
  select i.symbol,coalesce(e.data->>'name','Sonatel')
  from sirax_brvm_simulation.instruments i
  left join sirax_brvm_catalogue.current_entries() e on e.symbol=i.symbol
  where i.enabled and i.starts_on<=(p_at at time zone 'UTC')::date
    and (i.symbol='SNTS' or e.data->>'status'='listed')
  order by i.symbol
$$;
revoke execute on function sirax_brvm_simulation.universe_at(timestamptz) from public,anon,authenticated,service_role;
grant execute on function sirax_brvm_simulation.universe_at(timestamptz)
  to sirax_wallet_api,sirax_sim_orders_worker,sirax_sim_market_reader;
reset role;

alter table sirax_brvm_simulation.ticks add column universe_version integer not null default 1 check (universe_version>0);
-- Insert the version alongside the tick. Historical rows retain version 1.

set local role sirax_wallet_api;
create function sirax_brvm_simulation.cancel_inactive_orders(p_symbol text,p_at timestamptz)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare o sirax_brvm_simulation.orders%rowtype;
begin
  for o in select * from sirax_brvm_simulation.orders where symbol=p_symbol and terminal_reason is null
    order by priority for update loop
    perform sirax_brvm_simulation.finish_order(o,p_at,'instrument_disabled');
  end loop;
end;
$$;
revoke execute on function sirax_brvm_simulation.cancel_inactive_orders(text,timestamptz) from public,anon,authenticated,service_role;
grant execute on function sirax_brvm_simulation.cancel_inactive_orders(text,timestamptz) to sirax_brvm_admin_api;

alter function sirax_brvm_simulation.execute_order(sirax_brvm_simulation.orders,timestamptz) rename to execute_order_listed;
create function sirax_brvm_simulation.execute_order(o sirax_brvm_simulation.orders, p_at timestamptz)
returns sirax_brvm_simulation.orders language plpgsql set search_path=pg_catalog as $$
begin
  if not exists(select from sirax_brvm_simulation.universe_at(p_at) u where u.symbol=o.symbol) then
    return sirax_brvm_simulation.finish_order(o,p_at,'instrument_disabled');
  end if;
  return sirax_brvm_simulation.execute_order_listed(o,p_at);
end;
$$;
revoke execute on function sirax_brvm_simulation.execute_order(sirax_brvm_simulation.orders,timestamptz)
  from public,anon,authenticated,service_role;
alter function sirax_brvm_simulation.place_order(uuid,uuid,text,text,text,bigint,numeric,boolean) rename to place_order_engine;
revoke execute on function sirax_brvm_simulation.place_order_engine(uuid,uuid,text,text,text,bigint,numeric,boolean) from sirax_sim_orders_gateway;
create function sirax_brvm_simulation.place_order(p_user uuid,p_id uuid,p_symbol text,p_side text,
  p_kind text,p_qty bigint,p_limit numeric,p_wall_clock boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare logical_at timestamptz;
begin
  select at into strict logical_at from sirax_brvm_simulation.clock where id=1 for update;
  if not exists(select from sirax_brvm_simulation.orders where user_id=p_user and id=p_id) and
     not exists(select from sirax_brvm_simulation.universe_at(logical_at) u where u.symbol=p_symbol) then
    raise sqlstate 'PT409' using message='instrument_disabled';
  end if;
  return sirax_brvm_simulation.place_order_engine(p_user,p_id,p_symbol,p_side,p_kind,p_qty,p_limit,p_wall_clock);
end;
$$;
revoke execute on function sirax_brvm_simulation.place_order(uuid,uuid,text,text,text,bigint,numeric,boolean)
  from public,anon,authenticated,service_role;
grant execute on function sirax_brvm_simulation.place_order(uuid,uuid,text,text,text,bigint,numeric,boolean)
  to sirax_sim_orders_gateway;
reset role;

set local role sirax_brvm_admin_api;
create function sirax_brvm_simulation.admin_instruments(p_actor uuid,p_session uuid,p_action text,p_symbol text,p_reason text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare member sirax_brvm_admin.memberships%rowtype; logical_at timestamptz; activation date; previous sirax_brvm_simulation.instruments%rowtype;
begin
  perform pg_advisory_xact_lock(4984853,1);
  select * into member from sirax_brvm_admin.memberships m where m.user_id=p_actor and m.state='active';
  if not found or member.role_code not in ('super_admin','brvm_admin')
     or not sirax_brvm_admin.valid_session(p_actor,p_session,member.sessions_after) then raise sqlstate 'PT403'; end if;
  if p_action='read' then
    select at into strict logical_at from sirax_brvm_simulation.clock where id=1;
    return jsonb_build_object('rows',coalesce((select jsonb_agg(jsonb_build_object(
      'symbol',e.symbol,'name',e.data->>'name','status',e.data->>'status',
      'enabled',coalesce(i.enabled,false),'startsOn',nullif(i.starts_on,'-infinity'::date),
      'active', exists(select from sirax_brvm_simulation.universe_at(logical_at) u where u.symbol=e.symbol))
      order by e.symbol) from sirax_brvm_catalogue.current_entries() e
      left join sirax_brvm_simulation.instruments i on i.symbol=e.symbol),'[]'::jsonb));
  end if;
  if member.role_code <> 'super_admin' then raise sqlstate 'PT403'; end if;
  if p_symbol is null or p_symbol='SNTS' or p_action not in ('enable','disable')
    or not coalesce(length(btrim(p_reason)) between 1 and 240,false) then raise sqlstate '22023'; end if;
  select at into strict logical_at from sirax_brvm_simulation.clock where id=1 for update;
  select * into previous from sirax_brvm_simulation.instruments where symbol=p_symbol;
  if p_action='enable' then
    if not exists(select from sirax_brvm_catalogue.current_entries() e where e.symbol=p_symbol and e.data->>'status'='listed')
      then raise sqlstate 'PT409'; end if;
    if previous.enabled then return jsonb_build_object('symbol',p_symbol,'startsOn',previous.starts_on); end if;
    activation := (logical_at at time zone 'UTC')::date+1;
    while extract(isodow from activation)>5 loop activation:=activation+1; end loop;
    insert into sirax_brvm_simulation.instruments values (p_symbol,true,activation)
      on conflict(symbol) do update set enabled=true,starts_on=excluded.starts_on;
  else
    if previous.enabled is not true then raise sqlstate 'PT409'; end if;
    activation:=previous.starts_on;
    update sirax_brvm_simulation.instruments set enabled=false where symbol=p_symbol;
    perform sirax_brvm_simulation.cancel_inactive_orders(p_symbol,logical_at);
  end if;
  insert into sirax_brvm_simulation.instrument_events(symbol,actor,enabled,starts_on,reason)
    values(p_symbol,p_actor,p_action='enable',activation,btrim(p_reason));
  return jsonb_build_object('symbol',p_symbol,'startsOn',activation);
end;
$$;
revoke execute on function sirax_brvm_simulation.admin_instruments(uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function sirax_brvm_simulation.admin_instruments(uuid,uuid,text,text,text) to sirax_brvm_admin_edge;
reset role;
revoke create on schema sirax_brvm_simulation from sirax_brvm_admin_api, sirax_wallet_api;
commit;
