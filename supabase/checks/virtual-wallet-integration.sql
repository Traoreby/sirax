-- Run in an isolated test database after the migrations. No real accounts or funds.
begin;
insert into auth.users (id) values
    ('40000000-0000-4000-8000-000000000001'),
    ('40000000-0000-4000-8000-000000000002');

set local role service_role;
do $$
declare
    a uuid := '40000000-0000-4000-8000-000000000001';
    b uuid := '40000000-0000-4000-8000-000000000002';
    initial_id uuid := '50000000-0000-4000-8000-000000000001';
    deposit_id uuid := '50000000-0000-4000-8000-000000000002';
    result jsonb;
    older jsonb;
begin
    if public.sirax_wallet_read(a, null) is not null then raise exception 'Unexpected wallet'; end if;
    begin
        perform public.sirax_wallet_fund(a, 'create', initial_id, '99999');
        raise exception 'Capital below minimum accepted';
    exception when invalid_parameter_value then null;
    end;
    result := public.sirax_wallet_fund(a, 'create', initial_id, '100000');
    if result->>'balance' is distinct from '100000' or jsonb_array_length(result->'operations') <> 1
       or public.sirax_wallet_fund(a, 'create', initial_id, '100000') is distinct from result then
        raise exception 'Initial creation or replay failed';
    end if;
    begin
        perform public.sirax_wallet_fund(a, 'create', gen_random_uuid(), '200000');
        raise exception 'Second wallet accepted';
    exception when sqlstate 'PT409' then null;
    end;
    begin
        perform public.sirax_wallet_fund(a, 'deposit', deposit_id, '1.5');
        raise exception 'Fractional contribution accepted';
    exception when invalid_parameter_value then null;
    end;
    result := public.sirax_wallet_fund(a, 'deposit', deposit_id, '9007199254740993');
    if result->>'balance' is distinct from '9007199254840993'
       or result->>'deposits' is distinct from '9007199254740993'
       or result#>>'{operations,0,before}' is distinct from '100000'
       or result#>>'{operations,0,after}' is distinct from '9007199254840993'
       or public.sirax_wallet_fund(a, 'deposit', deposit_id, '9007199254740993') is distinct from result then
        raise exception 'Contribution, exact arithmetic or replay failed';
    end if;
    begin
        perform public.sirax_wallet_fund(a, 'deposit', deposit_id, '1');
        raise exception 'Conflicting idempotency key accepted';
    exception when sqlstate 'PT409' then null;
    end;
    if public.sirax_wallet_read(b, null) is not null then raise exception 'Wallet visible to B'; end if;
    begin
        perform public.sirax_wallet_read(b, deposit_id);
        raise exception 'History cursor from A usable by B';
    exception when sqlstate 'PT404' then null;
    end;
    begin
        perform public.sirax_wallet_fund(b, 'deposit', deposit_id, '12');
        raise exception 'Depositing without a wallet accepted';
    exception when sqlstate 'PT404' then null;
    end;
    for i in 1..20 loop
        perform public.sirax_wallet_fund(a, 'deposit', gen_random_uuid(), '1');
    end loop;
    result := public.sirax_wallet_read(a, null);
    older := public.sirax_wallet_read(a, (result->>'next')::uuid);
    if jsonb_array_length(result->'operations') <> 20 or jsonb_array_length(older->'operations') <> 2
       or older#>>'{operations,1,id}' is distinct from initial_id::text
       or older->>'next' is not null or result->>'initialCapital' is distinct from '100000' then
        raise exception 'History pagination or immutable capital failed';
    end if;
end;
$$;

reset role;
set local role sirax_wallet_api;
select set_config('sirax.wallet_user_id', '40000000-0000-4000-8000-000000000002', true);
do $$
begin
    if exists (select from sirax_private.virtual_wallets) or exists (select from sirax_private.virtual_wallet_operations) then
        raise exception 'RLS exposed wallet or history to B';
    end if;
    if has_column_privilege(current_user, 'sirax_private.virtual_wallets', 'initial_capital', 'UPDATE')
       or has_table_privilege(current_user, 'sirax_private.virtual_wallet_operations', 'UPDATE,DELETE')
       or has_function_privilege('anon', 'public.sirax_wallet_read(uuid,uuid)', 'EXECUTE')
       or has_function_privilege('authenticated', 'public.sirax_wallet_fund(uuid,text,uuid,text)', 'EXECUTE') then
        raise exception 'Unexpected write or RPC permissions';
    end if;
end;
$$;
rollback;
