create role sirax_wallet_api nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant sirax_wallet_api to current_user with set true, inherit true;
grant usage, create on schema public to sirax_wallet_api;
grant usage on schema sirax_private to sirax_wallet_api;

create table sirax_private.virtual_wallets (
    user_id uuid primary key references auth.users(id) on delete restrict,
    initial_capital numeric not null check (initial_capital >= 100000 and initial_capital::text ~ '^[0-9]+$'),
    balance numeric not null check (balance::text ~ '^[0-9]+$'),
    deposits_total numeric not null default 0 check (deposits_total::text ~ '^[0-9]+$'),
    last_seq bigint not null default 1 check (last_seq >= 1)
);

create table sirax_private.virtual_wallet_operations (
    user_id uuid not null references sirax_private.virtual_wallets(user_id) on delete restrict,
    id uuid not null,
    seq bigint not null,
    kind text not null check (kind in ('initial', 'deposit')),
    amount numeric not null check (amount > 0 and amount::text ~ '^[0-9]+$'),
    balance_before numeric not null check (balance_before::text ~ '^[0-9]+$'),
    balance_after numeric not null check (balance_after::text ~ '^[0-9]+$'),
    occurred_at timestamptz not null default clock_timestamp(),
    primary key (user_id, id),
    unique (user_id, seq),
    check (balance_after = balance_before + amount),
    check ((kind = 'initial' and seq = 1 and balance_before = 0) or (kind = 'deposit' and seq > 1))
);

alter table sirax_private.virtual_wallets enable row level security;
alter table sirax_private.virtual_wallets force row level security;
alter table sirax_private.virtual_wallet_operations enable row level security;
alter table sirax_private.virtual_wallet_operations force row level security;
revoke all on sirax_private.virtual_wallets, sirax_private.virtual_wallet_operations from public, anon, authenticated;
grant select, insert on sirax_private.virtual_wallets, sirax_private.virtual_wallet_operations to sirax_wallet_api;
grant update (balance, deposits_total, last_seq) on sirax_private.virtual_wallets to sirax_wallet_api;

create policy wallet_read on sirax_private.virtual_wallets for select to sirax_wallet_api
    using (user_id = nullif(current_setting('sirax.wallet_user_id', true), '')::uuid);
create policy wallet_create on sirax_private.virtual_wallets for insert to sirax_wallet_api
    with check (user_id = nullif(current_setting('sirax.wallet_user_id', true), '')::uuid);
create policy wallet_update on sirax_private.virtual_wallets for update to sirax_wallet_api
    using (user_id = nullif(current_setting('sirax.wallet_user_id', true), '')::uuid)
    with check (user_id = nullif(current_setting('sirax.wallet_user_id', true), '')::uuid);
create policy wallet_operation_read on sirax_private.virtual_wallet_operations for select to sirax_wallet_api
    using (user_id = nullif(current_setting('sirax.wallet_user_id', true), '')::uuid);
create policy wallet_operation_append on sirax_private.virtual_wallet_operations for insert to sirax_wallet_api
    with check (user_id = nullif(current_setting('sirax.wallet_user_id', true), '')::uuid);

create function public.sirax_wallet_read(p_user_id uuid, p_after uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
    before_seq bigint;
begin
    if p_user_id is null then raise sqlstate '42501'; end if;
    perform set_config('sirax.wallet_user_id', p_user_id::text, true);
    if p_after is not null then
        select seq into before_seq from sirax_private.virtual_wallet_operations
            where user_id = p_user_id and id = p_after;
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
                where user_id = wallet.user_id and (before_seq is null or seq < before_seq)
                order by seq desc limit 21
            ) latest
        ) history
        where wallet.user_id = p_user_id
    );
end;
$$;

create function public.sirax_wallet_fund(p_user_id uuid, p_action text, p_id uuid, p_amount text)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
    wallet sirax_private.virtual_wallets%rowtype;
    existing sirax_private.virtual_wallet_operations%rowtype;
    kind text;
    amount numeric;
begin
    if p_user_id is null then raise sqlstate '42501'; end if;
    if p_id is null or p_action is null or p_action not in ('create', 'deposit') or
        p_amount is null or p_amount !~ '^[0-9]+$' then raise sqlstate '22023'; end if;
    amount := p_amount::numeric;
    if amount < 1 or (p_action = 'create' and amount < 100000) then raise sqlstate '22023'; end if;
    perform set_config('sirax.wallet_user_id', p_user_id::text, true);
    kind := case when p_action = 'create' then 'initial' else 'deposit' end;

    if p_action = 'create' then
        insert into sirax_private.virtual_wallets (user_id, initial_capital, balance)
            values (p_user_id, amount, amount) on conflict (user_id) do nothing;
        if found then
            insert into sirax_private.virtual_wallet_operations
                (user_id, id, seq, kind, amount, balance_before, balance_after)
                values (p_user_id, p_id, 1, kind, amount, 0, amount);
            return public.sirax_wallet_read(p_user_id, null);
        end if;
    end if;

    select * into wallet from sirax_private.virtual_wallets where user_id = p_user_id for update;
    if not found then raise sqlstate 'PT404'; end if;
    select * into existing from sirax_private.virtual_wallet_operations where user_id = p_user_id and id = p_id;
    if found then
        if existing.kind <> kind or existing.amount <> amount then raise sqlstate 'PT409'; end if;
        return public.sirax_wallet_read(p_user_id, null);
    end if;
    if p_action = 'create' then raise sqlstate 'PT409'; end if;

    update sirax_private.virtual_wallets
        set balance = wallet.balance + amount, deposits_total = wallet.deposits_total + amount, last_seq = wallet.last_seq + 1
        where user_id = p_user_id;
    insert into sirax_private.virtual_wallet_operations
        (user_id, id, seq, kind, amount, balance_before, balance_after)
        values (p_user_id, p_id, wallet.last_seq + 1, kind, amount, wallet.balance, wallet.balance + amount);
    return public.sirax_wallet_read(p_user_id, null);
end;
$$;

alter function public.sirax_wallet_read(uuid, uuid) owner to sirax_wallet_api;
alter function public.sirax_wallet_fund(uuid, text, uuid, text) owner to sirax_wallet_api;
revoke create on schema public from sirax_wallet_api;
revoke execute on function public.sirax_wallet_read(uuid, uuid), public.sirax_wallet_fund(uuid, text, uuid, text)
    from public, anon, authenticated;
grant execute on function public.sirax_wallet_read(uuid, uuid), public.sirax_wallet_fund(uuid, text, uuid, text)
    to service_role;
