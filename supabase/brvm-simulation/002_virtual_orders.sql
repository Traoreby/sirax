-- Candidate only. Apply after the wallet migration and 001_local_market.sql in local staging.
begin;

create role sirax_sim_orders_gateway nologin noinherit nobypassrls;
create role sirax_sim_orders_worker nologin noinherit nobypassrls;
grant sirax_sim_orders_gateway, sirax_sim_orders_worker to current_user with set true, inherit false;
grant usage, create on schema sirax_brvm_simulation to sirax_wallet_api;
grant usage on schema sirax_brvm_simulation to sirax_sim_orders_gateway, sirax_sim_orders_worker;
grant select on sirax_brvm_simulation.clock to sirax_wallet_api;
grant update(id) on sirax_brvm_simulation.clock to sirax_wallet_api;
grant select on sirax_brvm_simulation.quotes to sirax_wallet_api;
create policy orders_read_clock on sirax_brvm_simulation.clock for select to sirax_wallet_api using (true);
create policy orders_lock_clock on sirax_brvm_simulation.clock for update to sirax_wallet_api using (true);
create policy orders_read_quote on sirax_brvm_simulation.quotes for select to sirax_wallet_api using (true);

create table sirax_brvm_simulation.orders (
    user_id uuid not null references sirax_private.virtual_wallets(user_id),
    id uuid not null,
    priority bigint generated always as identity unique,
    symbol text not null,
    side text not null check (side in ('buy','sell')),
    kind text not null check (kind in ('market','limit')),
    quantity bigint not null check (quantity > 0),
    limit_price numeric check (limit_price > 0 and scale(limit_price) = 0),
    accepted_at timestamptz not null,
    status text not null default 'pending' check (status in ('pending','partial','filled','cancelled','rejected')),
    terminal_reason text,
    filled bigint not null default 0 check (filled >= 0 and filled <= quantity),
    turnover numeric not null default 0 check (turnover >= 0),
    fee numeric not null default 0 check (fee >= 0),
    reserved_cash numeric not null default 0 check (reserved_cash >= 0),
    reserved_units bigint not null default 0 check (reserved_units >= 0),
    primary key (user_id,id),
    check ((kind = 'limit') = (limit_price is not null)),
    check ((status = 'filled') = (filled = quantity)),
    check (status <> 'partial' or (filled > 0 and filled < quantity)),
    check (status not in ('pending','cancelled','rejected') or filled = 0),
    check (terminal_reason is null or (reserved_cash = 0 and reserved_units = 0))
);
create index open_simulation_orders on sirax_brvm_simulation.orders (priority) where terminal_reason is null;
create index simulation_orders_history on sirax_brvm_simulation.orders (user_id, priority desc);

create table sirax_brvm_simulation.positions (
    user_id uuid not null references sirax_private.virtual_wallets(user_id),
    symbol text not null,
    quantity bigint not null check (quantity >= 0),
    remaining_cost numeric not null check (remaining_cost >= 0 and scale(remaining_cost) = 0),
    primary key (user_id, symbol),
    check (quantity > 0 or remaining_cost = 0)
);
create table sirax_brvm_simulation.consumption (
    at timestamptz not null,
    symbol text not null,
    total bigint not null check (total >= 0),
    used bigint not null default 0 check (used >= 0 and used <= total),
    primary key (at,symbol),
    foreign key (at,symbol) references sirax_brvm_simulation.quotes(at,symbol)
);
create table sirax_brvm_simulation.executions (
    user_id uuid not null,
    id uuid not null default gen_random_uuid(),
    order_id uuid not null,
    at timestamptz not null,
    symbol text not null,
    quantity bigint not null check (quantity > 0),
    price numeric not null check (price > 0 and scale(price) = 0),
    fee numeric not null check (fee >= 0),
    cash_delta numeric not null,
    cost_released numeric not null check (cost_released >= 0),
    primary key (user_id,id),
    unique (user_id,order_id,at),
    foreign key (user_id,order_id) references sirax_brvm_simulation.orders(user_id,id),
    foreign key (at,symbol) references sirax_brvm_simulation.quotes(at,symbol)
);
create table sirax_brvm_simulation.order_events (
    seq bigint generated always as identity primary key,
    user_id uuid not null,
    order_id uuid not null,
    at timestamptz not null,
    status text not null,
    reason text,
    foreign key (user_id,order_id) references sirax_brvm_simulation.orders(user_id,id)
);
create index simulation_order_events_history on sirax_brvm_simulation.order_events (user_id,order_id,seq);

alter table sirax_private.virtual_wallet_operations
    drop constraint virtual_wallet_operations_kind_check,
    drop constraint virtual_wallet_operations_amount_check,
    drop constraint virtual_wallet_operations_check1,
    add column execution_id uuid,
    add constraint wallet_execution_reference foreign key (user_id,execution_id)
        references sirax_brvm_simulation.executions(user_id,id),
    add constraint wallet_execution_once unique (user_id,execution_id),
    add constraint wallet_operation_category check (
        scale(amount) = 0 and (
            (kind = 'initial' and seq = 1 and amount > 0 and balance_before = 0 and execution_id is null) or
            (kind = 'deposit' and seq > 1 and amount > 0 and execution_id is null) or
            (kind = 'buy' and seq > 1 and amount < 0 and execution_id is not null) or
            (kind = 'sell' and seq > 1 and amount >= 0 and execution_id is not null)
        )
    );

-- Private runtime role shared with the existing wallet journal. Owner scoping
-- for new objects is enforced by the command entry points, not caller arguments.
do $$
declare name text;
begin
    foreach name in array array['orders','positions','consumption','executions','order_events'] loop
        execute format('alter table sirax_brvm_simulation.%I enable row level security', name);
        execute format('alter table sirax_brvm_simulation.%I force row level security', name);
        execute format('create policy engine_access on sirax_brvm_simulation.%I to sirax_wallet_api using (true) with check (true)', name);
    end loop;
end;
$$;
grant select,insert,update on sirax_brvm_simulation.orders,sirax_brvm_simulation.positions,sirax_brvm_simulation.consumption to sirax_wallet_api;
grant select,insert on sirax_brvm_simulation.executions,sirax_brvm_simulation.order_events to sirax_wallet_api;

set local role sirax_wallet_api;

create function sirax_brvm_simulation.commission(p_turnover numeric)
returns numeric language sql immutable set search_path=pg_catalog as $$
    select ceil(p_turnover / 500);
$$;

create function sirax_brvm_simulation.is_open(p_at timestamptz)
returns boolean language sql immutable set search_path=pg_catalog as $$
    select extract(isodow from p_at at time zone 'UTC') between 1 and 5
      and (p_at at time zone 'UTC')::time >= time '09:00'
      and (p_at at time zone 'UTC')::time < time '15:00';
$$;

create function sirax_brvm_simulation.log_order(o sirax_brvm_simulation.orders, p_at timestamptz)
returns void language sql set search_path=pg_catalog as $$
    insert into sirax_brvm_simulation.order_events (user_id,order_id,at,status,reason)
    values (o.user_id,o.id,p_at,o.status,o.terminal_reason);
$$;

create function sirax_brvm_simulation.finish_order(o sirax_brvm_simulation.orders, p_at timestamptz, p_reason text)
returns sirax_brvm_simulation.orders language plpgsql set search_path=pg_catalog as $$
begin
    update sirax_brvm_simulation.orders
    set status=case when filled>0 then 'partial' when p_reason='no_liquidity' then 'rejected' else 'cancelled' end,
        terminal_reason=p_reason, reserved_cash=0,reserved_units=0
    where user_id=o.user_id and id=o.id and terminal_reason is null returning * into o;
    if found then perform sirax_brvm_simulation.log_order(o,p_at); end if;
    return o;
end;
$$;

-- Called only by entry points that already hold the clock lock.
create function sirax_brvm_simulation.execute_order(o sirax_brvm_simulation.orders, p_at timestamptz)
returns sirax_brvm_simulation.orders language plpgsql set search_path=pg_catalog as $$
declare
    q sirax_brvm_simulation.quotes%rowtype;
    pos sirax_brvm_simulation.positions%rowtype;
    wallet sirax_private.virtual_wallets%rowtype;
    fill bigint;
    ticket uuid;
    gross numeric;
    commission numeric;
    delta numeric;
    released numeric := 0;
    remaining bigint;
    next_turnover numeric;
begin
    select * into q from sirax_brvm_simulation.quotes where at=p_at and symbol=o.symbol;
    if not found or (o.kind='limit' and ((o.side='buy' and q.price>o.limit_price) or
        (o.side='sell' and q.price<o.limit_price))) then return o; end if;
    if exists (select 1 from sirax_brvm_simulation.executions
        where user_id=o.user_id and order_id=o.id and at=p_at) then return o; end if;
    insert into sirax_brvm_simulation.consumption (at,symbol,total) values (p_at,o.symbol,q.liquidity)
        on conflict do nothing;
    select least(total-used,o.quantity-o.filled) into fill from sirax_brvm_simulation.consumption
        where at=p_at and symbol=o.symbol for update;
    if fill=0 then return o; end if;

    perform set_config('sirax.wallet_user_id',o.user_id::text,true);
    select * into strict wallet from sirax_private.virtual_wallets where user_id=o.user_id for update;
    gross := fill::numeric*q.price;
    next_turnover := o.turnover+gross;
    commission := sirax_brvm_simulation.commission(next_turnover)-o.fee;
    remaining := o.quantity-o.filled-fill;

    if o.side='buy' then
        delta := -gross-commission;
        insert into sirax_brvm_simulation.positions as p (user_id,symbol,quantity,remaining_cost)
            values (o.user_id,o.symbol,fill,-delta)
            on conflict (user_id,symbol) do update
                set quantity=p.quantity+excluded.quantity,remaining_cost=p.remaining_cost+excluded.remaining_cost;
    else
        delta := gross-commission;
        select * into strict pos from sirax_brvm_simulation.positions where user_id=o.user_id and symbol=o.symbol;
        released := case when fill=pos.quantity then pos.remaining_cost else trunc(pos.remaining_cost*fill/pos.quantity) end;
        update sirax_brvm_simulation.positions set quantity=quantity-fill,remaining_cost=remaining_cost-released
            where user_id=o.user_id and symbol=o.symbol;
    end if;

    update sirax_brvm_simulation.consumption set used=used+fill where at=p_at and symbol=o.symbol;
    insert into sirax_brvm_simulation.executions (user_id,order_id,at,symbol,quantity,price,fee,cash_delta,cost_released)
        values (o.user_id,o.id,p_at,o.symbol,fill,q.price,commission,delta,released) returning id into ticket;
    update sirax_private.virtual_wallets set balance=balance+delta,last_seq=last_seq+1 where user_id=o.user_id;
    insert into sirax_private.virtual_wallet_operations (user_id,id,seq,kind,amount,balance_before,balance_after,execution_id)
        values (o.user_id,ticket,wallet.last_seq+1,o.side,delta,wallet.balance,wallet.balance+delta,ticket);

    update sirax_brvm_simulation.orders
    set filled=filled+fill, turnover=next_turnover, fee=fee+commission,
        status=case when remaining=0 then 'filled' else 'partial' end,
        terminal_reason=case when remaining=0 then 'filled' when kind='market' then 'liquidity_remainder' end,
        reserved_units=case when kind='limit' and side='sell' then remaining else 0 end,
        reserved_cash=case when kind='limit' and side='buy' and remaining>0 then
            remaining*limit_price + sirax_brvm_simulation.commission(next_turnover+remaining*limit_price) -
            sirax_brvm_simulation.commission(next_turnover) else 0 end
    where user_id=o.user_id and id=o.id returning * into o;
    perform sirax_brvm_simulation.log_order(o,p_at);
    return o;
end;
$$;

create function sirax_brvm_simulation.place_order(
    p_user uuid,p_id uuid,p_symbol text,p_side text,p_kind text,p_qty bigint,p_limit numeric,p_wall_clock boolean
) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
    runtime timestamptz;
    wallet sirax_private.virtual_wallets%rowtype;
    o sirax_brvm_simulation.orders%rowtype;
    reference_price numeric;
    cash_needed numeric := 0;
    reason text;
begin
    if p_user is null or p_id is null or p_symbol is null or p_symbol !~ '^[A-Z0-9]{1,16}$'
       or p_side is null or p_side not in ('buy','sell') or p_kind is null or p_kind not in ('market','limit')
       or p_qty is null or p_qty not between 1 and 1000000000 or p_wall_clock is null
       or (p_kind='limit' and (p_limit is null or p_limit not between 1 and 1000000000 or scale(p_limit)<>0))
       or (p_kind='market' and p_limit is not null) then raise sqlstate '22023'; end if;
    select at into strict runtime from sirax_brvm_simulation.clock where id=1 for update;
    select * into o from sirax_brvm_simulation.orders where user_id=p_user and id=p_id;
    if found then
        if (o.symbol,o.side,o.kind,o.quantity,o.limit_price) is distinct from (p_symbol,p_side,p_kind,p_qty,p_limit)
            then raise sqlstate 'PT409' using message='order_conflict'; end if;
        return to_jsonb(o);
    end if;
    perform set_config('sirax.wallet_user_id',p_user::text,true);
    select * into wallet from sirax_private.virtual_wallets where user_id=p_user for update;
    if not found then raise sqlstate 'PT404' using message='wallet_not_found'; end if;
    select price into reference_price from sirax_brvm_simulation.quotes where at=runtime and symbol=p_symbol;
    if not sirax_brvm_simulation.is_open(runtime) then reason := 'session_closed';
    elsif p_wall_clock and runtime <> date_bin(interval '5 minutes',clock_timestamp(),timestamptz '2000-01-01 00:00+00')
        then reason := 'stale_quote';
    elsif reference_price is null then reason := 'quote_unavailable';
    elsif p_side='buy' then
        cash_needed := p_qty*coalesce(p_limit,reference_price);
        cash_needed := cash_needed+sirax_brvm_simulation.commission(cash_needed);
        if wallet.balance-(select coalesce(sum(reserved_cash),0) from sirax_brvm_simulation.orders
                      where user_id=p_user and terminal_reason is null) < cash_needed then reason := 'insufficient_cash'; end if;
    elsif (select coalesce(max(quantity),0) from sirax_brvm_simulation.positions where user_id=p_user and symbol=p_symbol) -
          (select coalesce(sum(reserved_units),0) from sirax_brvm_simulation.orders
             where user_id=p_user and symbol=p_symbol and terminal_reason is null) < p_qty then reason := 'insufficient_units';
    end if;
    insert into sirax_brvm_simulation.orders
        (user_id,id,symbol,side,kind,quantity,limit_price,accepted_at,status,terminal_reason,reserved_cash,reserved_units)
    values (p_user,p_id,p_symbol,p_side,p_kind,p_qty,p_limit,runtime,case when reason is null then 'pending' else 'rejected' end,reason,
        case when reason is null and p_side='buy' then cash_needed else 0 end,
        case when reason is null and p_side='sell' then p_qty else 0 end)
    returning * into o;
    perform sirax_brvm_simulation.log_order(o,runtime);
    if reason is null and p_kind='market' then
        o := sirax_brvm_simulation.execute_order(o,runtime);
        if o.filled=0 then o := sirax_brvm_simulation.finish_order(o,runtime,'no_liquidity'); end if;
    end if;
    return to_jsonb(o);
end;
$$;

create function sirax_brvm_simulation.cancel_order(p_user uuid,p_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
    runtime timestamptz;
    o sirax_brvm_simulation.orders%rowtype;
begin
    select at into strict runtime from sirax_brvm_simulation.clock where id=1 for update;
    select * into o from sirax_brvm_simulation.orders where user_id=p_user and id=p_id;
    if not found then raise sqlstate 'PT404' using message='order_not_found'; end if;
    if o.terminal_reason is null then o := sirax_brvm_simulation.finish_order(o,runtime,'user_cancelled'); end if;
    return to_jsonb(o);
end;
$$;

-- Called by the clock in its PostgreSQL transaction before saving the new cursor.
create function sirax_brvm_simulation.settle_slot(p_at timestamptz)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare
    previous timestamptz;
    o sirax_brvm_simulation.orders%rowtype;
begin
    select at into strict previous from sirax_brvm_simulation.clock where id=1 for update;
    if p_at<=previous then return; end if;
    if not sirax_brvm_simulation.is_open(p_at) then
        for o in select * from sirax_brvm_simulation.orders where terminal_reason is null order by priority loop
            perform sirax_brvm_simulation.finish_order(o,p_at,'session_ended');
        end loop;
        return;
    end if;
    for o in select * from sirax_brvm_simulation.orders
        where terminal_reason is null and kind='limit' and accepted_at<p_at order by priority loop
        if (o.accepted_at at time zone 'UTC')::date <> (p_at at time zone 'UTC')::date then
            perform sirax_brvm_simulation.finish_order(o,p_at,'session_ended');
        else
            perform sirax_brvm_simulation.execute_order(o,p_at);
        end if;
    end loop;
end;
$$;

create function sirax_brvm_simulation.order_snapshot(p_user uuid,p_before bigint default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare result jsonb;
begin
    perform set_config('sirax.wallet_user_id',p_user::text,true);
    select jsonb_build_object(
        'balance',w.balance::text,
        'reserved',coalesce((select sum(reserved_cash) from sirax_brvm_simulation.orders
            where user_id=p_user and terminal_reason is null),0)::text,
        'positions',coalesce((select jsonb_agg(jsonb_build_object('symbol',p.symbol,'quantity',p.quantity::text,
             'available',(p.quantity-coalesce((select sum(reserved_units) from sirax_brvm_simulation.orders
                      where user_id=p_user and symbol=p.symbol and terminal_reason is null),0))::text,
             'cost',p.remaining_cost::text,'pru',round(p.remaining_cost/p.quantity,2)::text) order by p.symbol)
             from sirax_brvm_simulation.positions p where user_id=p_user and p.quantity>0),'[]'),
        'orders',coalesce((select jsonb_agg(to_jsonb(o)-'user_id' || jsonb_build_object(
                'limit_price',o.limit_price::text,'fee',o.fee::text,'turnover',o.turnover::text,
                'priority',o.priority::text,
                'executions',coalesce((select jsonb_agg(jsonb_build_object('at',e.at,'quantity',e.quantity,
                    'price',e.price::text,'fee',e.fee::text,'cash_delta',e.cash_delta::text,
                    'cost_released',e.cost_released::text) order by e.at)
                    from sirax_brvm_simulation.executions e where e.user_id=p_user and e.order_id=o.id),'[]'),
                'events',coalesce((select jsonb_agg(jsonb_build_object('at',event.at,'status',event.status,'reason',event.reason)
                    order by event.seq) from sirax_brvm_simulation.order_events event
                    where event.user_id=p_user and event.order_id=o.id),'[]')
             ) order by o.priority desc) from (select * from sirax_brvm_simulation.orders
                 where user_id=p_user and (p_before is null or priority<p_before) order by priority desc limit 20) o),'[]')
    ) into result from sirax_private.virtual_wallets w where w.user_id=p_user;
    if not found then raise sqlstate 'PT404' using message='wallet_not_found'; end if;
    return result;
end;
$$;

reset role;

-- The existing funding API retains its two operation kinds and cursor shape.
create or replace function public.sirax_wallet_read(p_user_id uuid, p_after uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
    before_seq bigint;
begin
    if p_user_id is null then raise sqlstate '42501'; end if;
    perform set_config('sirax.wallet_user_id', p_user_id::text, true);
    if p_after is not null then
        select seq into before_seq from sirax_private.virtual_wallet_operations
            where user_id = p_user_id and id = p_after and kind in ('initial','deposit');
        if not found then raise sqlstate 'PT404'; end if;
    end if;

    return (
        select jsonb_build_object(
            'initialCapital', wallet.initial_capital::text, 'deposits', wallet.deposits_total::text,
            'balance', wallet.balance::text, 'operations', history.operations, 'next', history.next_cursor)
        from sirax_private.virtual_wallets wallet
        cross join lateral (
            select coalesce(jsonb_agg(jsonb_build_object(
                'id', id, 'kind', kind, 'amount', amount::text, 'before', balance_before::text,
                'after', balance_after::text, 'at', occurred_at) order by seq desc)
                filter (where row_no <= 20), '[]'::jsonb) as operations,
                case when count(*) > 20 then max(id::text) filter (where row_no = 20) end as next_cursor
            from (
                select *, row_number() over (order by seq desc) as row_no
                from sirax_private.virtual_wallet_operations
                where user_id = wallet.user_id and kind in ('initial','deposit') and (before_seq is null or seq < before_seq)
                order by seq desc limit 21
            ) latest
        ) history
        where wallet.user_id = p_user_id
    );
end;
$$;
revoke create on schema sirax_brvm_simulation from sirax_wallet_api;
revoke execute on all functions in schema sirax_brvm_simulation from public,anon,authenticated,service_role;
grant execute on function sirax_brvm_simulation.place_order(uuid,uuid,text,text,text,bigint,numeric,boolean),
    sirax_brvm_simulation.cancel_order(uuid,uuid),sirax_brvm_simulation.order_snapshot(uuid,bigint) to sirax_sim_orders_gateway;
grant execute on function sirax_brvm_simulation.settle_slot(timestamptz) to sirax_sim_orders_worker;

commit;

