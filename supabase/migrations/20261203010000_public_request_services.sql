create role sirax_public_api nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant sirax_public_api to current_user with set true, inherit true;
grant usage, create on schema public to sirax_public_api;
grant usage on schema sirax_private to sirax_public_api;

alter table sirax_private.contact_requests add column request_hash bytea;
alter table sirax_private.consultation_requests add column request_hash bytea;
alter table sirax_private.transfer_requests
    add column request_hash bytea,
    add column from_country text check (from_country ~ '^[A-Z]{2}$'),
    add column to_country text check (to_country ~ '^[A-Z]{2}$' and to_country <> from_country),
    add column send_currency text check (send_currency ~ '^[A-Z]{3}$'),
    add column receive_currency text check (receive_currency ~ '^[A-Z]{3}$'),
    add column amount numeric check (amount > 0 and amount <= 9007199254740991),
    add column status text not null default 'pending_review'
        check (status in ('pending_review', 'under_review', 'closed')),
    add constraint transfer_request_details_complete check (
        num_nonnulls(from_country, to_country, send_currency, receive_currency, amount) in (0, 5)
    );

alter table sirax_private.notification_logs
    add column attempts integer not null default 0,
    add column retry_at timestamptz not null default now(),
    add column lease_id uuid,
    add column sent_at timestamptz;

create index contact_request_rate_idx on sirax_private.contact_requests (lower(email), created_at);
create index consultation_request_rate_idx on sirax_private.consultation_requests (lower(email), created_at);
create index contact_request_time_idx on sirax_private.contact_requests (created_at);
create index consultation_request_time_idx on sirax_private.consultation_requests (created_at);
create index notification_pending_idx on sirax_private.notification_logs (retry_at) where state = 'pending';

grant select (id, email, created_at, request_hash), insert
    on sirax_private.contact_requests, sirax_private.consultation_requests to sirax_public_api;
grant select (id, user_id, created_at, request_hash, status), insert
    on sirax_private.transfer_requests to sirax_public_api;
grant select, insert, update (state, attempts, retry_at, lease_id, sent_at)
    on sirax_private.notification_logs to sirax_public_api;

create policy api_contact_read on sirax_private.contact_requests for select to sirax_public_api using (true);
create policy api_contact_insert on sirax_private.contact_requests for insert to sirax_public_api with check (true);
create policy api_consultation_read on sirax_private.consultation_requests for select to sirax_public_api using (true);
create policy api_consultation_insert on sirax_private.consultation_requests for insert to sirax_public_api with check (true);
create policy api_transfer_read_own on sirax_private.transfer_requests for select to sirax_public_api
    using (user_id = nullif(current_setting('sirax.user_id', true), '')::uuid);
create policy api_transfer_insert_own on sirax_private.transfer_requests for insert to sirax_public_api
    with check (user_id = nullif(current_setting('sirax.user_id', true), '')::uuid);
create policy api_notification_read on sirax_private.notification_logs for select to sirax_public_api using (true);
create policy api_notification_insert on sirax_private.notification_logs for insert to sirax_public_api with check (true);
create policy api_notification_update on sirax_private.notification_logs for update to sirax_public_api using (true) with check (true);

create function public.sirax_submit_request(p_kind text, p_id uuid, p_locale text, p_data jsonb, p_user_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
    existing_hash bytea;
    fingerprint bytea := sha256(convert_to(jsonb_build_array(p_locale, p_data, p_user_id)::text, 'UTF8'));
    email_address text := lower(p_data->>'email');
    request_table regclass;
    aggregate_count bigint;
    email_count bigint;
begin
    if p_id is null or p_locale is null or p_locale not in ('fr','en') or p_data is null then
        raise sqlstate '22023' using message = 'invalid_request';
    end if;
    if p_kind = 'transfer' then
        if p_user_id is null then raise sqlstate '42501' using message = 'auth_required'; end if;
        perform set_config('sirax.user_id', p_user_id::text, true);
        perform pg_advisory_xact_lock(hashtextextended('sirax:transfer:' || p_user_id::text, 0));
        select request_hash into existing_hash from sirax_private.transfer_requests where id = p_id;
        if found then
            if existing_hash is distinct from fingerprint then raise sqlstate '23505' using message = 'request_conflict'; end if;
            return p_id;
        end if;
        if (select count(*) from sirax_private.transfer_requests where user_id = p_user_id
            and created_at > now() - interval '1 hour') >= 5 then
            raise sqlstate 'PT429' using message = 'rate_limited';
        end if;
        if p_data->>'amount' is null or p_data->>'amount' !~ '^[0-9]{1,16}(\.[0-9]{1,4})?$'
          or num_nonnulls(p_data->>'from', p_data->>'to', p_data->>'send', p_data->>'receive', p_data->>'purpose') <> 5 then
            raise sqlstate '22023' using message = 'invalid_request';
        end if;
        insert into sirax_private.transfer_requests
            (id, user_id, locale, purpose, from_country, to_country, send_currency, receive_currency, amount, request_hash)
        values (p_id, p_user_id, p_locale, p_data->>'purpose', p_data->>'from', p_data->>'to',
            p_data->>'send', p_data->>'receive', (p_data->>'amount')::numeric, fingerprint);
        insert into sirax_private.notification_logs (transfer_request_id) values (p_id);
        return p_id;
    end if;

    if p_user_id is not null or p_kind is null or p_kind not in ('contact','consultation') or email_address is null
      or email_address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
        raise sqlstate '22023' using message = 'invalid_request';
    end if;
    request_table := case p_kind when 'contact' then 'sirax_private.contact_requests'::regclass
        else 'sirax_private.consultation_requests'::regclass end;
    perform pg_advisory_xact_lock(hashtextextended('sirax:' || p_kind, 0));
    execute format('select request_hash from %s where id = $1', request_table) into existing_hash using p_id;
    if existing_hash is not null then
        if existing_hash is distinct from fingerprint then raise sqlstate '23505' using message = 'request_conflict'; end if;
        return p_id;
    end if;
    execute format('select count(*) from %s where created_at > now() - interval ''1 minute''', request_table)
        into aggregate_count;
    execute format('select count(*) from %s where lower(email) = $1 and created_at > now() - interval ''10 minutes''', request_table)
        into email_count using email_address;
    if aggregate_count >= 30 or email_count >= 3 then raise sqlstate 'PT429' using message = 'rate_limited'; end if;
    if p_kind = 'contact' then
        insert into sirax_private.contact_requests (id, locale, name, email, subject, message, request_hash)
            values (p_id, p_locale, p_data->>'name', email_address, p_data->>'subject', p_data->>'message', fingerprint);
        insert into sirax_private.notification_logs (contact_request_id) values (p_id);
    else
        insert into sirax_private.consultation_requests (id, locale, name, email, message, request_hash)
            values (p_id, p_locale, p_data->>'name', email_address, p_data->>'message', fingerprint);
        insert into sirax_private.notification_logs (consultation_request_id) values (p_id);
    end if;
    return p_id;
end;
$$;

create function public.sirax_read_transfer(p_id uuid, p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
    perform set_config('sirax.user_id', coalesce(p_user_id::text, ''), true);
    return (select jsonb_build_object('id', r.id, 'status', r.status, 'notification', n.state)
      from sirax_private.transfer_requests r
      left join sirax_private.notification_logs n on n.transfer_request_id = r.id
      where r.id = p_id and r.user_id = p_user_id order by n.created_at desc limit 1);
end;
$$;

create function public.sirax_claim_notification()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    job sirax_private.notification_logs;
begin
    update sirax_private.notification_logs set state = 'failed', lease_id = null
      where state = 'pending' and attempts >= 5 and retry_at <= now();
    update sirax_private.notification_logs set attempts = attempts + 1, lease_id = gen_random_uuid(), retry_at = now() + interval '5 minutes'
      where id = (select id from sirax_private.notification_logs where state = 'pending' and retry_at <= now()
        order by retry_at, id for update skip locked limit 1)
      returning * into job;
    if not found then return null; end if;
    return jsonb_build_object('id', job.id, 'lease_id', job.lease_id,
      'reference', coalesce(job.contact_request_id, job.consultation_request_id, job.transfer_request_id),
      'kind', case when job.contact_request_id is not null then 'contact'
        when job.consultation_request_id is not null then 'consultation' else 'transfer' end);
end;
$$;

create function public.sirax_finish_notification(p_id uuid, p_lease uuid, p_outcome text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
    if p_outcome is null or p_outcome not in ('sent','retry','failed') then
        raise sqlstate '22023' using message = 'invalid_outcome';
    end if;
    update sirax_private.notification_logs
      set state = case when p_outcome = 'retry' and attempts < 5 then 'pending'
        when p_outcome = 'sent' then 'sent' else 'failed' end,
        retry_at = now() + least(120, 5 * attempts * attempts) * interval '1 minute',
        sent_at = case when p_outcome = 'sent' then now() end,
        lease_id = null
      where id = p_id and lease_id = p_lease and state = 'pending';
    return found;
end;
$$;

alter function public.sirax_submit_request(text, uuid, text, jsonb, uuid) owner to sirax_public_api;
alter function public.sirax_read_transfer(uuid, uuid) owner to sirax_public_api;
alter function public.sirax_claim_notification() owner to sirax_public_api;
alter function public.sirax_finish_notification(uuid, uuid, text) owner to sirax_public_api;
revoke create on schema public from sirax_public_api;

revoke all on function public.sirax_submit_request(text, uuid, text, jsonb, uuid),
    public.sirax_read_transfer(uuid, uuid), public.sirax_claim_notification(),
    public.sirax_finish_notification(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.sirax_submit_request(text, uuid, text, jsonb, uuid),
    public.sirax_read_transfer(uuid, uuid), public.sirax_claim_notification(),
    public.sirax_finish_notification(uuid, uuid, text) to service_role;
