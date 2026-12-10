-- Candidate for isolated Phase 3 only. Requires 002_virtual_orders.sql.
begin;

alter table sirax_brvm_simulation.clock add column slot_minutes integer not null default 5
    check (slot_minutes in (5,10,15));
create table sirax_brvm_simulation.valuation_accounts (
    user_id uuid primary key references sirax_private.virtual_wallets(user_id)
);
create table sirax_brvm_simulation.valuations (
    id bigint generated always as identity primary key,
    user_id uuid not null references sirax_brvm_simulation.valuation_accounts,
    event_key text not null,
    at timestamptz not null,
    kind text not null check (kind in ('anchor','close','before_deposit','after_deposit')),
    journal_seq bigint not null,
    movement_id uuid,
    cash numeric not null,
    reserved numeric not null check (reserved between 0 and cash),
    securities numeric,
    total numeric,
    marks jsonb not null,
    complete_session boolean not null,
    unique (user_id,event_key),
    foreign key (user_id,movement_id) references sirax_private.virtual_wallet_operations(user_id,id),
    check (total is not distinct from cash+securities)
);
create index valuation_series on sirax_brvm_simulation.valuations(user_id,id);
alter table sirax_brvm_simulation.valuation_accounts enable row level security;
alter table sirax_brvm_simulation.valuation_accounts force row level security;
alter table sirax_brvm_simulation.valuations enable row level security;
alter table sirax_brvm_simulation.valuations force row level security;
create policy valuation_accounts_engine on sirax_brvm_simulation.valuation_accounts to sirax_wallet_api using (true);
create policy valuation_engine on sirax_brvm_simulation.valuations to sirax_wallet_api using (true);
grant select,insert on sirax_brvm_simulation.valuation_accounts,sirax_brvm_simulation.valuations to sirax_wallet_api;
grant select(session_date) on sirax_brvm_simulation.ticks to sirax_wallet_api;
create policy valuation_read_sessions on sirax_brvm_simulation.ticks for select to sirax_wallet_api using (true);
grant create on schema sirax_brvm_simulation to sirax_wallet_api;
set local role sirax_wallet_api;

create function sirax_brvm_simulation.portfolio_mark(p_user uuid,p_quote timestamptz)
returns jsonb language sql stable set search_path=pg_catalog as $$
  select jsonb_build_object(
    'cash',w.balance::text,'initial',w.initial_capital::text,'deposits',w.deposits_total::text,
    'seq',w.last_seq::text,'reserved',r.cash::text,'available',(w.balance-r.cash)::text,
    'realized',coalesce((select sum(cash_delta-cost_released) from sirax_brvm_simulation.executions
         where user_id=p_user and cash_delta>=0),0)::text,
    'marks',m.marks,'securities',m.value::text,'total',(w.balance+m.value)::text,
    'latent',(m.value-m.cost)::text)
  from sirax_private.virtual_wallets w
  cross join lateral (select coalesce(sum(reserved_cash),0) as cash from sirax_brvm_simulation.orders
       where user_id=p_user and terminal_reason is null) r
  cross join lateral (
    select case when count(q.price)=count(*) then coalesce(sum(p.quantity::numeric*q.price),0) end as value,
      coalesce(sum(p.remaining_cost),0) as cost,
      coalesce(jsonb_agg(jsonb_build_object('symbol',p.symbol,'quantity',p.quantity::text,
        'cost',p.remaining_cost::text,'pru',round(p.remaining_cost/p.quantity,2)::text,
        'price',q.price::text,'quoteAt',q.at,'value',(p.quantity::numeric*q.price)::text,
        'latent',(p.quantity::numeric*q.price-p.remaining_cost)::text) order by p.symbol),'[]') as marks
    from sirax_brvm_simulation.positions p left join sirax_brvm_simulation.quotes q
      on q.symbol=p.symbol and q.at=p_quote where p.user_id=p_user and p.quantity>0
  ) m where w.user_id=p_user;
$$;

-- The clock lock precedes the wallet lock in every mutating entry point.
create function sirax_brvm_simulation.capture_value(p_user uuid,p_at timestamptz,p_quote timestamptz,
    p_kind text,p_key text,p_movement uuid,p_complete boolean)
returns void language plpgsql set search_path=pg_catalog as $$
declare mark jsonb;
begin
  perform set_config('sirax.wallet_user_id',p_user::text,true);
  perform 1 from sirax_private.virtual_wallets where user_id=p_user for update;
  mark := sirax_brvm_simulation.portfolio_mark(p_user,p_quote);
  insert into sirax_brvm_simulation.valuations(user_id,event_key,at,kind,journal_seq,movement_id,cash,reserved,securities,total,marks,complete_session)
  values(p_user,p_key,p_at,p_kind,(mark->>'seq')::bigint,p_movement,(mark->>'cash')::numeric,
      (mark->>'reserved')::numeric,(mark->>'securities')::numeric,(mark->>'total')::numeric,mark->'marks',p_complete)
  on conflict(user_id,event_key) do nothing;
end;
$$;

create function sirax_brvm_simulation.fund_portfolio(p_user uuid,p_action text,p_id uuid,p_amount text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare c sirax_brvm_simulation.clock%rowtype; price_at timestamptz; already boolean; result jsonb;
begin
  if p_user is null or p_id is null or p_amount is null or p_amount !~ '^[0-9]{1,18}$'
     or p_action is null or p_action not in ('create','deposit') then raise sqlstate '22023'; end if;
  select * into strict c from sirax_brvm_simulation.clock where id=1 for update;
  price_at := case when sirax_brvm_simulation.is_open(c.at) then c.at
    when (c.at at time zone 'UTC')::time=time '15:00' then c.at-make_interval(mins=>c.slot_minutes) end;
  perform set_config('sirax.wallet_user_id',p_user::text,true);
  if p_action='create' then
    result := public.sirax_wallet_fund(p_user,p_action,p_id,p_amount);
  end if;
  if not exists(select 1 from sirax_private.virtual_wallets where user_id=p_user) then raise sqlstate 'PT404'; end if;
  insert into sirax_brvm_simulation.valuation_accounts values(p_user) on conflict do nothing;
  perform sirax_brvm_simulation.capture_value(p_user,c.at,price_at,'anchor','anchor',null,true);
  if p_action='create' then return result; end if;
  select exists(select 1 from sirax_private.virtual_wallet_operations where user_id=p_user and id=p_id) into already;
  if not already then
    -- The before point has no movement FK yet. Both points and the deposit commit together.
    perform sirax_brvm_simulation.capture_value(p_user,c.at,price_at,'before_deposit','before:'||p_id,null,true);
  end if;
  result := public.sirax_wallet_fund(p_user,p_action,p_id,p_amount);
  if not already then
    perform sirax_brvm_simulation.capture_value(p_user,c.at,price_at,'after_deposit','after:'||p_id,p_id,true);
  end if;
  return result;
end;
$$;

create function sirax_brvm_simulation.capture_close(p_at timestamptz,p_minutes integer)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid; complete boolean;
begin
  if (p_at at time zone 'UTC')::time <> time '15:00' or p_minutes not in (5,10,15) then raise sqlstate '22023'; end if;
  perform 1 from sirax_brvm_simulation.clock where id=1 for update;
  select count(*)=360/p_minutes into complete from sirax_brvm_simulation.ticks
    where session_date=(p_at at time zone 'UTC')::date;
  for u in select user_id from sirax_brvm_simulation.valuation_accounts order by user_id loop
    perform sirax_brvm_simulation.capture_value(u,p_at,p_at-make_interval(mins=>p_minutes),
      'close','close:'||(p_at at time zone 'UTC')::date,null,complete);
  end loop;
end;
$$;

create function sirax_brvm_simulation.portfolio_return(p_user uuid,p_sessions integer)
returns numeric language plpgsql stable set search_path=pg_catalog as $$
declare
  anchor sirax_brvm_simulation.valuations%rowtype; last_point sirax_brvm_simulation.valuations%rowtype;
  v sirax_brvm_simulation.valuations%rowtype; before_point sirax_brvm_simulation.valuations%rowtype;
  basis numeric; product numeric := 1; expected date; closes integer := 0;
begin
  select * into last_point from sirax_brvm_simulation.valuations where user_id=p_user and kind='close' order by id desc limit 1;
  if not found then return null; end if;
  if p_sessions=0 then
    select * into anchor from sirax_brvm_simulation.valuations where user_id=p_user and kind='anchor';
  else
    select * into anchor from sirax_brvm_simulation.valuations where user_id=p_user and kind='close'
        order by id desc offset p_sessions limit 1;
  end if;
  if not found or anchor.total is null or anchor.total<=0 or not anchor.complete_session then return null; end if;
  if exists(select 1 from sirax_private.virtual_wallet_operations f where f.user_id=p_user and f.kind='deposit'
      and f.seq>anchor.journal_seq and f.seq<=last_point.journal_seq and not exists(
        select 1 from sirax_brvm_simulation.valuations a where a.user_id=p_user and a.movement_id=f.id and a.kind='after_deposit'))
     then return null; end if;
  basis := anchor.total;
  expected := (anchor.at at time zone 'UTC')::date;
  if (anchor.at at time zone 'UTC')::time>=time '15:00' then expected := expected+1; end if;
  for v in select * from sirax_brvm_simulation.valuations where user_id=p_user
      and id>anchor.id and id<=last_point.id order by id loop
    if v.total is null then return null; end if;
    if v.kind='before_deposit' then
      if basis<=0 or before_point.id is not null then return null; end if;
      product := product*(v.total/basis);
      before_point := v;
    elsif v.kind='after_deposit' then
      if before_point.id is null or v.journal_seq<>before_point.journal_seq+1
        or v.total<=0 or not exists(select 1 from sirax_private.virtual_wallet_operations f
          where f.user_id=p_user and f.id=v.movement_id and f.seq=v.journal_seq and f.amount=v.total-before_point.total)
        then return null; end if;
      basis := v.total;
      before_point := null;
    elsif v.kind='close' then
      while extract(isodow from expected)>5 loop expected := expected+1; end loop;
      if expected<>(v.at at time zone 'UTC')::date or not v.complete_session or basis<=0
         or before_point.id is not null then return null; end if;
      product := product*(v.total/basis);
      basis := v.total;
      expected := expected+1;
      closes := closes+1;
    end if;
  end loop;
  if closes=0 or before_point.id is not null then return null; end if;
  return round((product-1)*100,2);
end;
$$;

create function sirax_brvm_simulation.portfolio_report(p_user uuid,p_sessions integer,p_before bigint default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare c sirax_brvm_simulation.clock%rowtype; price_at timestamptz; mark jsonb; twr numeric; final_at timestamptz; expected date;
begin
  if p_user is null or p_sessions is null or p_sessions not in (0,5,30) then raise sqlstate '22023'; end if;
  perform set_config('sirax.wallet_user_id',p_user::text,true);
  select * into strict c from sirax_brvm_simulation.clock where id=1 for share;
  price_at := case when sirax_brvm_simulation.is_open(c.at) then c.at
   when (c.at at time zone 'UTC')::time=time '15:00' then c.at-make_interval(mins=>c.slot_minutes) end;
  mark := sirax_brvm_simulation.portfolio_mark(p_user,price_at);
  if mark is null then raise sqlstate 'PT404'; end if;
  select max(at) into final_at from sirax_brvm_simulation.valuations where user_id=p_user and kind='close';
  expected := (c.at at time zone 'UTC')::date;
  if (c.at at time zone 'UTC')::time<time '15:00' then expected := expected-1; end if;
  while extract(isodow from expected)>5 loop expected := expected-1; end loop;
  if (final_at at time zone 'UTC')::date=expected then
    twr := sirax_brvm_simulation.portfolio_return(p_user,p_sessions);
  end if;
  return mark || jsonb_build_object('asOf',c.at,'returnPercent',twr::text,'returnAsOf',final_at,
    'points',coalesce((select jsonb_agg(to_jsonb(v)-'id'||jsonb_build_object('id',id::text) order by id) from (
      select id,at,kind,total::text,complete_session from sirax_brvm_simulation.valuations
      where user_id=p_user and kind in ('anchor','close')
      order by id desc limit (case when p_sessions=0 then 60 else p_sessions+1 end)
    ) v),'[]'),
    'journal',coalesce((select jsonb_agg(to_jsonb(f)-'seq'||jsonb_build_object('seq',seq::text) order by seq desc) from (
      select id,seq,kind,amount::text,balance_after::text,occurred_at,execution_id
      from sirax_private.virtual_wallet_operations where user_id=p_user and (p_before is null or seq<p_before)
      order by seq desc limit 20
    ) f),'[]'));
end;
$$;
reset role;
revoke create on schema sirax_brvm_simulation from sirax_wallet_api;
revoke execute on function sirax_brvm_simulation.portfolio_mark(uuid,timestamptz),
  sirax_brvm_simulation.capture_value(uuid,timestamptz,timestamptz,text,text,uuid,boolean),
  sirax_brvm_simulation.fund_portfolio(uuid,text,uuid,text),sirax_brvm_simulation.capture_close(timestamptz,integer),
  sirax_brvm_simulation.portfolio_return(uuid,integer),sirax_brvm_simulation.portfolio_report(uuid,integer,bigint) from public;
grant execute on function sirax_brvm_simulation.fund_portfolio(uuid,text,uuid,text),
  sirax_brvm_simulation.portfolio_report(uuid,integer,bigint) to sirax_sim_orders_gateway;
grant execute on function sirax_brvm_simulation.capture_close(timestamptz,integer) to sirax_sim_orders_worker;
commit;
