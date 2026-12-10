-- Local candidate. Requires Phase 3A role registry and 003_portfolio_valuations.
begin;
alter table sirax_brvm_simulation.ticks add column expected_slots integer not null default 72
    check(expected_slots in (72,36,24));
create table sirax_brvm_simulation.engine_settings (
    id integer primary key check(id=1),
    paused boolean not null default false,
    resume_pending boolean not null default false,
    next_minutes integer check(next_minutes in (5,10,15)),
    next_volatility integer check(next_volatility between 1 and 800),
    volatility integer not null check(volatility between 1 and 800)
);
create table sirax_brvm_simulation.engine_events (
    id bigint generated always as identity primary key,
    actor uuid,
    sim_at timestamptz not null,
    recorded_at timestamptz not null default clock_timestamp(),
    action text not null check(action in ('pause','resume','configure','clock_error')),
    reason text not null check(length(trim(reason)) between 1 and 240),
    before_state jsonb,
    after_state jsonb
);
alter table sirax_brvm_simulation.engine_settings enable row level security;
alter table sirax_brvm_simulation.engine_settings force row level security;
alter table sirax_brvm_simulation.engine_events enable row level security;
alter table sirax_brvm_simulation.engine_events force row level security;
create policy settings_admin on sirax_brvm_simulation.engine_settings to sirax_brvm_admin_api using(true);
create policy events_admin on sirax_brvm_simulation.engine_events to sirax_brvm_admin_api using(true);
-- The existing Phase 3A server role checks membership and Auth state.
grant usage,create on schema sirax_brvm_simulation to sirax_brvm_admin_api;
grant select,update(id) on sirax_brvm_simulation.clock to sirax_brvm_admin_api;
create policy simulation_admin_clock on sirax_brvm_simulation.clock to sirax_brvm_admin_api using(true);
grant select,update on sirax_brvm_simulation.engine_settings to sirax_brvm_admin_api;
grant select,insert on sirax_brvm_simulation.engine_events to sirax_brvm_admin_api;
grant usage on schema sirax_brvm_simulation to sirax_brvm_admin_edge;
grant select on sirax_brvm_simulation.engine_settings to sirax_wallet_api;
create policy settings_order_engine on sirax_brvm_simulation.engine_settings for select to sirax_wallet_api using(true);

grant create on schema sirax_brvm_simulation to sirax_wallet_api;
set local role sirax_wallet_api;
create function sirax_brvm_simulation.engine_order_counts()
returns jsonb language sql security definer set search_path=pg_catalog as $$
  select jsonb_build_object('open',count(*) filter(where terminal_reason is null),
    'filled',count(*) filter(where status='filled'),'partial',count(*) filter(where status='partial'),
    'rejected',count(*) filter(where status='rejected'))
  from sirax_brvm_simulation.orders;
$$;
reset role;
revoke create on schema sirax_brvm_simulation from sirax_wallet_api;
revoke execute on function sirax_brvm_simulation.engine_order_counts() from public,anon,authenticated,service_role;
grant execute on function sirax_brvm_simulation.engine_order_counts() to sirax_brvm_admin_api;

set local role sirax_brvm_admin_api;
create function sirax_brvm_simulation.admin_engine(p_actor uuid,p_session uuid,p_action text,
    p_reason text default null,p_minutes integer default null,p_volatility integer default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare membership sirax_brvm_admin.memberships%rowtype; logical_at timestamptz; cadence integer;
  old_settings sirax_brvm_simulation.engine_settings%rowtype; new_settings sirax_brvm_simulation.engine_settings%rowtype;
begin
  perform pg_advisory_xact_lock(4984853,1);
  select * into membership from sirax_brvm_admin.memberships where user_id=p_actor and state='active';
  if not found or not sirax_brvm_admin.valid_session(p_actor,p_session,membership.sessions_after) then raise sqlstate 'PT403'; end if;
  if membership.role_code not in ('super_admin','brvm_admin') then raise sqlstate 'PT403'; end if;
  select at,slot_minutes into strict logical_at,cadence from sirax_brvm_simulation.clock where id=1 for update;
  select * into strict old_settings from sirax_brvm_simulation.engine_settings where id=1;
  if p_action='read' then
    return jsonb_build_object('clock',logical_at,'canConfigure',membership.role_code='super_admin','minutes',cadence,'settings',to_jsonb(old_settings)-'id',
      'orders',sirax_brvm_simulation.engine_order_counts(),
      'events',coalesce((select jsonb_agg(to_jsonb(e) order by id desc) from
        (select * from sirax_brvm_simulation.engine_events order by id desc limit 40) e),'[]'));
  end if;
  if membership.role_code<>'super_admin' then raise sqlstate 'PT403'; end if;
  if p_reason is null or length(trim(p_reason)) not between 1 and 240 then raise sqlstate '22023'; end if;
  case p_action
  when 'pause' then
    update sirax_brvm_simulation.engine_settings set paused=true,resume_pending=false where id=1 returning * into new_settings;
  when 'resume' then
    update sirax_brvm_simulation.engine_settings set paused=false,resume_pending=paused or resume_pending where id=1 returning * into new_settings;
  when 'configure' then
    if p_minutes is null or p_minutes not in (5,10,15) or p_volatility is null or p_volatility not between 1 and 800
       then raise sqlstate '22023'; end if;
    update sirax_brvm_simulation.engine_settings set next_minutes=p_minutes,next_volatility=p_volatility where id=1 returning * into new_settings;
  else raise sqlstate '22023';
  end case;
  insert into sirax_brvm_simulation.engine_events(actor,sim_at,action,reason,before_state,after_state)
    values(p_actor,logical_at,p_action,trim(p_reason),to_jsonb(old_settings),to_jsonb(new_settings));
  return jsonb_build_object('clock',logical_at,'settings',to_jsonb(new_settings)-'id');
end;
$$;
reset role;
revoke create on schema sirax_brvm_simulation from sirax_brvm_admin_api;
revoke execute on function sirax_brvm_simulation.admin_engine(uuid,uuid,text,text,integer,integer)
  from public,anon,authenticated,service_role;
grant execute on function sirax_brvm_simulation.admin_engine(uuid,uuid,text,text,integer,integer) to sirax_brvm_admin_edge;

-- Preserve the original Phase 2 command and wrap it with the simulation pause gate.
alter function sirax_brvm_simulation.place_order(uuid,uuid,text,text,text,bigint,numeric,boolean)
  rename to place_order_unpaused;
revoke execute on function sirax_brvm_simulation.place_order_unpaused(uuid,uuid,text,text,text,bigint,numeric,boolean)
  from sirax_sim_orders_gateway;
grant create on schema sirax_brvm_simulation to sirax_wallet_api;
set local role sirax_wallet_api;
create function sirax_brvm_simulation.place_order(p_user uuid,p_id uuid,p_symbol text,p_side text,
    p_kind text,p_qty bigint,p_limit numeric,p_wall_clock boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
  perform 1 from sirax_brvm_simulation.clock where id=1 for update;
  if not exists(select 1 from sirax_brvm_simulation.orders where user_id=p_user and id=p_id) then
    if exists(select 1 from sirax_brvm_simulation.engine_settings where id=1 and (paused or resume_pending))
      then raise sqlstate 'PT409' using message='engine_paused'; end if;
    if p_wall_clock and exists(select 1 from sirax_brvm_simulation.clock where id=1
      and sirax_brvm_simulation.is_open(at)
      and at<>date_bin(make_interval(mins=>slot_minutes),clock_timestamp(),timestamptz '2000-01-01 UTC'))
      then raise sqlstate 'PT409' using message='stale_quote'; end if;
  end if;
  return sirax_brvm_simulation.place_order_unpaused(p_user,p_id,p_symbol,p_side,p_kind,p_qty,p_limit,false);
end;
$$;
reset role;
revoke create on schema sirax_brvm_simulation from sirax_wallet_api;
revoke execute on function sirax_brvm_simulation.place_order(uuid,uuid,text,text,text,bigint,numeric,boolean)
  from public,anon,authenticated,service_role;
grant execute on function sirax_brvm_simulation.place_order(uuid,uuid,text,text,text,bigint,numeric,boolean) to sirax_sim_orders_gateway;
commit;
