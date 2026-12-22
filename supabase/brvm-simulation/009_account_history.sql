-- Additive, read-only history for the authenticated virtual wallet.
begin;
set local lock_timeout = '5s';
grant create on schema sirax_brvm_simulation to sirax_wallet_api;
set local role sirax_wallet_api;

create function sirax_brvm_simulation.order_history_page(
  p_user uuid, p_before bigint, p_from date, p_to date, p_query text,
  p_symbols text[], p_side text, p_kind text, p_status text
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare result jsonb;
begin
  perform set_config('sirax.wallet_user_id', p_user::text, true);
  if not exists (select from sirax_private.virtual_wallets where user_id=p_user) then
    raise sqlstate 'PT404' using message='wallet_not_found';
  end if;
  with selected as materialized (
    select id,priority,symbol,side,kind,accepted_at,quantity,filled,limit_price,status,terminal_reason,fee,turnover
    from sirax_brvm_simulation.orders
    where user_id=p_user and (p_before is null or priority<p_before)
      and (p_from is null or accepted_at >= p_from::timestamp at time zone 'UTC')
      and (p_to is null or accepted_at < (p_to+1)::timestamp at time zone 'UTC')
      and (p_side is null or side=p_side) and (p_kind is null or kind=p_kind)
      and (p_status is null or status=p_status)
      and (p_query is null or strpos(lower(symbol),lower(p_query))>0
        or strpos(id::text,lower(p_query))>0 or symbol=any(p_symbols))
    order by priority desc limit 21
  ), visible as (
    select * from selected order by priority desc limit 20
  )
  select jsonb_build_object(
    'rows', coalesce(jsonb_agg(jsonb_build_object(
      'id',id,'priority',priority::text,'symbol',symbol,'side',side,'kind',kind,
      'accepted_at',accepted_at,'quantity',quantity::text,'filled',filled::text,
      'limit_price',limit_price::text,'status',status,'terminal_reason',terminal_reason,
      'fee',fee::text,'turnover',turnover::text,
      'average_price',case when filled>0 then round(turnover/filled,2)::text end
    ) order by priority desc),'[]'::jsonb),
    'next',case when (select count(*) from selected)>20 then min(priority)::text end
  ) into result from visible;
  return result;
end;
$$;

create function sirax_brvm_simulation.order_history_detail(p_user uuid,p_id uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare result jsonb;
begin
  perform set_config('sirax.wallet_user_id',p_user::text,true);
  select jsonb_build_object(
    'executions',coalesce((select jsonb_agg(jsonb_build_object(
      'id',e.id,'at',e.at,'quantity',e.quantity::text,'price',e.price::text,
      'fee',e.fee::text,'cash_delta',e.cash_delta::text) order by e.at,e.id)
      from sirax_brvm_simulation.executions e where e.user_id=p_user and e.order_id=p_id),'[]'::jsonb),
    'events',coalesce((select jsonb_agg(jsonb_build_object('at',e.at,'status',e.status,'reason',e.reason)
      order by e.seq) from sirax_brvm_simulation.order_events e
      where e.user_id=p_user and e.order_id=p_id),'[]'::jsonb)
  ) into result from sirax_brvm_simulation.orders where user_id=p_user and id=p_id;
  if result is null then raise sqlstate 'PT404' using message='order_not_found'; end if;
  return result;
end;
$$;

create function sirax_brvm_simulation.cash_statement_page(
  p_user uuid,p_before bigint,p_from date,p_to date,p_query text,
  p_symbols text[],p_direction text,p_kind text
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare result jsonb;
begin
  perform set_config('sirax.wallet_user_id',p_user::text,true);
  if not exists (select from sirax_private.virtual_wallets where user_id=p_user) then
    raise sqlstate 'PT404' using message='wallet_not_found';
  end if;
  with selected as materialized (
    select w.id,w.seq,w.kind,w.amount,w.balance_before,w.balance_after,w.occurred_at,
      e.order_id,e.symbol,e.quantity,e.price,e.fee,e.at as executed_at
    from sirax_private.virtual_wallet_operations w
    left join sirax_brvm_simulation.executions e on e.user_id=w.user_id and e.id=w.execution_id
    where w.user_id=p_user and (p_before is null or w.seq<p_before)
      and (p_from is null or w.occurred_at >= p_from::timestamp at time zone 'UTC')
      and (p_to is null or w.occurred_at < (p_to+1)::timestamp at time zone 'UTC')
      and (p_direction is null or (p_direction='debit' and w.amount<0)
        or (p_direction='credit' and w.amount>=0))
      and (p_kind is null or w.kind=p_kind)
      and (p_query is null or strpos(w.id::text,lower(p_query))>0
        or strpos(e.order_id::text,lower(p_query))>0
        or strpos(lower(e.symbol),lower(p_query))>0 or e.symbol=any(p_symbols))
    order by w.seq desc limit 21
  ), visible as (
    select * from selected order by seq desc limit 20
  )
  select jsonb_build_object(
    'rows',coalesce(jsonb_agg(jsonb_build_object(
      'id',id,'seq',seq::text,'kind',kind,'amount',amount::text,
      'balance_before',balance_before::text,'balance_after',balance_after::text,
      'occurred_at',occurred_at,'order_id',order_id,'symbol',symbol,'quantity',quantity::text,
      'price',price::text,'fee',fee::text,'executed_at',executed_at
    ) order by seq desc),'[]'::jsonb),
    'next',case when (select count(*) from selected)>20 then min(seq)::text end
  ) into result from visible;
  return result;
end;
$$;
reset role;
revoke create on schema sirax_brvm_simulation from sirax_wallet_api;
revoke execute on function sirax_brvm_simulation.order_history_page(uuid,bigint,date,date,text,text[],text,text,text),
  sirax_brvm_simulation.order_history_detail(uuid,uuid),
  sirax_brvm_simulation.cash_statement_page(uuid,bigint,date,date,text,text[],text,text)
  from public,anon,authenticated,service_role;
grant execute on function sirax_brvm_simulation.order_history_page(uuid,bigint,date,date,text,text[],text,text,text),
  sirax_brvm_simulation.order_history_detail(uuid,uuid),
  sirax_brvm_simulation.cash_statement_page(uuid,bigint,date,date,text,text[],text,text)
  to sirax_sim_orders_gateway;
commit;
