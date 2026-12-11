-- Local candidate. Private, read-only checks used by the simulation gateway.
begin;

-- The migration operator owns this narrow Auth check, as in Phase 3A.
create function sirax_brvm_simulation.active_session(p_user uuid, p_session uuid, p_aal text)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select sirax_brvm_admin.confirmed_user(p_user)
    and exists (
      select from auth.sessions s
      where s.id = p_session and s.user_id = p_user
        and (s.not_after is null or s.not_after > statement_timestamp())
        and coalesce(s.aal::text,'aal1') = p_aal
        and (
          (p_aal = 'aal1' and not exists (
            select from auth.mfa_factors f where f.user_id = p_user and f.status::text = 'verified'
          ))
          or (p_aal = 'aal2' and exists (
            select from auth.mfa_factors f
            where f.id = s.factor_id and f.user_id = p_user and f.status::text = 'verified'
          ))
        )
    );
$$;
revoke execute on function sirax_brvm_simulation.active_session(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function sirax_brvm_simulation.active_session(uuid,uuid,text) to sirax_sim_orders_gateway;

grant create on schema sirax_brvm_simulation to sirax_wallet_api;
set local role sirax_wallet_api;
create function sirax_brvm_simulation.estimate_order(p_user uuid,p_symbol text,p_side text,p_kind text,
  p_qty bigint,p_limit numeric,p_wall_clock boolean)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  item record;
  price numeric;
  turnover numeric;
  fee numeric;
  cash numeric;
  reason text;
begin
  if not coalesce(p_user is not null and p_symbol ~ '^[A-Z0-9]{1,16}$' and p_side in ('buy','sell')
    and p_qty between 1 and 1000000000 and p_wall_clock is not null and
    ((p_kind = 'market' and p_limit is null) or
     (p_kind = 'limit' and p_limit between 1 and 1000000000 and scale(p_limit) = 0)),false)
  then raise sqlstate '22023'; end if;
  perform set_config('sirax.wallet_user_id',p_user::text,true);
  select k.at,k.slot_minutes,s.paused or s.resume_pending as paused,
    w.balance-coalesce((
      select sum(o.reserved_cash) from sirax_brvm_simulation.orders o
      where o.user_id=p_user and o.terminal_reason is null
    ),0) as available_cash,
    coalesce(p.quantity,0)-coalesce((
      select sum(o.reserved_units) from sirax_brvm_simulation.orders o
      where o.user_id=p_user and o.symbol=p_symbol and o.terminal_reason is null
    ),0) as available_units,
    q.price, q.liquidity-coalesce(c.used,0) as liquidity,
    exists(select from sirax_brvm_simulation.universe_at(k.at) u where u.symbol=p_symbol) as eligible
  into item
  from sirax_private.virtual_wallets w
  cross join sirax_brvm_simulation.clock k
  join sirax_brvm_simulation.engine_settings s on s.id=k.id
  left join sirax_brvm_simulation.positions p on p.user_id=w.user_id and p.symbol=p_symbol
  left join sirax_brvm_simulation.quotes q on q.at=k.at and q.symbol=p_symbol
  left join sirax_brvm_simulation.consumption c on c.at=q.at and c.symbol=q.symbol
  where w.user_id=p_user and k.id=1;
  if not found then raise sqlstate 'PT404'; end if;

  price := coalesce(p_limit,item.price);
  turnover := price*p_qty;
  fee := sirax_brvm_simulation.commission(turnover);
  cash := case p_side when 'buy' then turnover+fee else turnover-fee end;
  reason := case
    when item.paused then 'engine_paused'
    when not item.eligible then 'instrument_disabled'
    when not sirax_brvm_simulation.is_open(item.at) then 'session_closed'
    when p_wall_clock and item.at <> date_bin(make_interval(mins=>item.slot_minutes),clock_timestamp(),timestamptz '2000-01-01 UTC')
      then 'stale_quote'
    when item.price is null then 'quote_unavailable'
    when p_side='buy' and cash>item.available_cash then 'insufficient_cash'
    when p_side='sell' and p_qty>item.available_units then 'insufficient_units'
    when p_kind='market' and item.liquidity=0 then 'no_liquidity'
  end;
  return jsonb_build_object('at',item.at,'reference',item.price::text,'price',price::text,'turnover',turnover::text,
    'fee',fee::text,'net',cash::text,'cash',item.available_cash::text,'available',item.available_units::text,
    'liquidity',item.liquidity::text,'reason',reason);
end;
$$;
reset role;
revoke create on schema sirax_brvm_simulation from sirax_wallet_api;
revoke execute on function sirax_brvm_simulation.estimate_order(uuid,text,text,text,bigint,numeric,boolean) from public,anon,authenticated,service_role;
grant execute on function sirax_brvm_simulation.estimate_order(uuid,text,text,text,bigint,numeric,boolean) to sirax_sim_orders_gateway;
commit;
