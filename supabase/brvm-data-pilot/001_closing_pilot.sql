-- Deliberately outside supabase/migrations. Install only in an approved isolated environment.
begin;

create schema sirax_brvm_data authorization sirax_brvm_admin_api;
revoke all on schema sirax_brvm_data from public, anon, authenticated, service_role;

set local role sirax_brvm_admin_api;

create table sirax_brvm_data.source_rights (
    id uuid primary key default gen_random_uuid(),
    source_name text not null check (length(trim(source_name)) between 1 and 100),
    source_url text not null check (source_url ~ '^https://(www\.)?brvm\.org/[A-Za-z0-9_./%-]+$'),
    evidence text not null check (length(trim(evidence)) between 1 and 240),
    coverage_from date not null,
    coverage_to date not null check (coverage_to >= coverage_from),
    valid_from timestamptz not null,
    expires_at timestamptz not null check (expires_at > valid_from),
    revoked_at timestamptz,
    recorded_by uuid not null,
    recorded_at timestamptz not null default statement_timestamp()
);

create table sirax_brvm_data.close_revisions (
    id uuid primary key default gen_random_uuid(),
    session_date date not null,
    right_id uuid not null references sirax_brvm_data.source_rights,
    fingerprint bytea not null,
    close_xof numeric(18,4) not null check (close_xof > 0),
    composite_points numeric(18,4) not null check (composite_points > 0),
    close_change_percent numeric(12,4) check (close_change_percent >= -100),
    index_change_percent numeric(12,4) check (index_change_percent >= -100),
    volume bigint check (volume between 0 and 9007199254740991),
    origin_url text not null check (origin_url ~ '^https://(www\.)?brvm\.org/[A-Za-z0-9_./%-]+$'),
    observed_at timestamptz,
    collected_at timestamptz not null default statement_timestamp(),
    contributor uuid not null,
    reviewer uuid check (reviewer <> contributor),
    reviewed_at timestamptz,
    constraint pilot_revision_identity unique (right_id, session_date, fingerprint),
    unique (session_date, id)
);

create table sirax_brvm_data.close_publications (
    id uuid primary key default gen_random_uuid(),
    session_date date not null,
    revision_id uuid not null,
    publisher uuid not null,
    published_at timestamptz not null default statement_timestamp(),
    ended_at timestamptz,
    foreign key (session_date, revision_id) references sirax_brvm_data.close_revisions (session_date, id)
);

create unique index pilot_one_current_close on sirax_brvm_data.close_publications (session_date desc) where ended_at is null;

create table sirax_brvm_data.audit_events (
    id uuid primary key default gen_random_uuid(),
    actor uuid not null,
    event text not null check (event in ('register_right', 'revoke_right', 'import', 'approve', 'publish', 'withdraw')),
    subject uuid not null,
    reason text not null check (length(trim(reason)) between 1 and 240),
    details jsonb not null default '{}'::jsonb,
    occurred_at timestamptz not null default statement_timestamp()
);

alter table sirax_brvm_data.source_rights enable row level security;
alter table sirax_brvm_data.source_rights force row level security;
alter table sirax_brvm_data.close_revisions enable row level security;
alter table sirax_brvm_data.close_revisions force row level security;
alter table sirax_brvm_data.close_publications enable row level security;
alter table sirax_brvm_data.close_publications force row level security;
alter table sirax_brvm_data.audit_events enable row level security;
alter table sirax_brvm_data.audit_events force row level security;
create policy pilot_rights_server on sirax_brvm_data.source_rights to sirax_brvm_admin_api using (true) with check (true);
create policy pilot_revisions_server on sirax_brvm_data.close_revisions to sirax_brvm_admin_api using (true) with check (true);
create policy pilot_publications_server on sirax_brvm_data.close_publications to sirax_brvm_admin_api using (true) with check (true);
create policy pilot_audit_append on sirax_brvm_data.audit_events for insert to sirax_brvm_admin_api with check (true);
create policy pilot_audit_read on sirax_brvm_data.audit_events for select to sirax_brvm_admin_api using (true);

reset role;

create function public.sirax_brvm_pilot_command(p_action text, p_reason text, p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
    claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
    actor uuid := (claims->>'sub')::uuid;
    actor_role text;
    source_right sirax_brvm_data.source_rights%rowtype;
    revision sirax_brvm_data.close_revisions%rowtype;
    publication sirax_brvm_data.close_publications%rowtype;
    session_date date;
    source_id uuid;
    input_fingerprint bytea;
    subject uuid;
begin
    if actor is null or claims->>'role' is distinct from 'authenticated'
        or claims->>'aal' is distinct from 'aal2' then raise sqlstate 'PT403'; end if;

    -- Same lock as Phase 3A membership changes. Check membership after acquiring it.
    perform pg_advisory_xact_lock(4984853, 1);
    select m.role_code into actor_role from sirax_brvm_admin.memberships m
    where m.user_id = actor and m.state = 'active'
        and sirax_brvm_admin.valid_session(actor, (claims->>'session_id')::uuid, m.sessions_after);
    if actor_role is null then raise sqlstate 'PT403'; end if;
    if p_action = 'queue' then
        return jsonb_build_object(
            'rights', (select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) from (
                select id, source_name, valid_from, expires_at, coverage_from, coverage_to, revoked_at
                from sirax_brvm_data.source_rights order by recorded_at desc limit 50
            ) s),
            'revisions', (select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from (
                select r.id, r.session_date, r.close_xof, r.composite_points, r.origin_url, r.right_id,
                    r.close_change_percent, r.index_change_percent, r.volume,
                    r.reviewed_at is not null as approved,
                    p.id as current_publication_id, p.revision_id = r.id as published,
                    exists (select from sirax_brvm_data.close_revisions other where other.session_date = r.session_date
                        and (other.close_xof, other.composite_points, other.close_change_percent,
                            other.index_change_percent, other.volume) is distinct from
                            (r.close_xof, r.composite_points, r.close_change_percent,
                            r.index_change_percent, r.volume)) as conflict,
                    previous.close_xof as published_close_xof, previous.composite_points as published_composite_points
                from sirax_brvm_data.close_revisions r
                left join sirax_brvm_data.close_publications p on p.session_date = r.session_date and p.ended_at is null
                left join sirax_brvm_data.close_revisions previous on previous.id = p.revision_id
                order by r.collected_at desc, r.id limit 50
            ) r),
            'audit', case when actor_role = 'super_admin' then (
                select coalesce(jsonb_agg(to_jsonb(a)), '[]'::jsonb) from (
                    select e.id, e.actor, e.event, e.subject, e.reason, e.occurred_at
                    from sirax_brvm_data.audit_events e order by e.occurred_at desc, e.id limit 50
                ) a
            ) end);
    end if;
    if p_reason is null or length(trim(p_reason)) not between 1 and 240
        or jsonb_typeof(p_payload) is distinct from 'object' or pg_column_size(p_payload) > 8192 then
        raise sqlstate 'PT400';
    end if;

    case p_action
    when 'register_right' then
        if actor_role <> 'super_admin' then raise sqlstate 'PT403'; end if;
        -- A record covers the exact two pilot series, manual storage and authenticated web display.
        if p_payload->'manual_storage_and_authenticated_display_authorized' is distinct from 'true'::jsonb
            or (p_payload->>'valid_from')::timestamptz < '2000-01-01'
            or (p_payload->>'expires_at')::timestamptz > '2100-01-01' then raise sqlstate 'PT400'; end if;
        insert into sirax_brvm_data.source_rights (source_name, source_url, evidence,
            coverage_from, coverage_to, valid_from, expires_at, recorded_by)
        values (trim(p_payload->>'source_name'), p_payload->>'source_url', trim(p_payload->>'evidence'),
            (p_payload->>'coverage_from')::date, (p_payload->>'coverage_to')::date,
            (p_payload->>'valid_from')::timestamptz, (p_payload->>'expires_at')::timestamptz, actor)
        returning id into subject;
    when 'revoke_right' then
        if actor_role <> 'super_admin' then raise sqlstate 'PT403'; end if;
        update sirax_brvm_data.source_rights set revoked_at = clock_timestamp()
        where id = (p_payload->>'id')::uuid and revoked_at is null returning id into subject;
    when 'import' then
        if actor_role not in ('super_admin', 'brvm_admin', 'editor') then raise sqlstate 'PT403'; end if;
        if p_payload->>'session_date' is null or (p_payload->>'session_date') !~ '^\d{4}-\d{2}-\d{2}$'
            or exists (select from jsonb_object_keys(p_payload) as keys(key)
                where key not in ('right_id', 'session_date', 'origin_url', 'observed_at', 'close_xof',
                    'composite_points', 'close_change_percent', 'index_change_percent', 'volume'))
            or exists (select from jsonb_each(p_payload) e where e.key in ('close_xof', 'composite_points',
                'close_change_percent', 'index_change_percent', 'volume')
                and jsonb_typeof(e.value) not in ('number', 'null'))
            or coalesce((p_payload->>'volume')::numeric % 1, 0) <> 0
            or (p_payload->>'observed_at') is not null
                and (p_payload->>'observed_at') !~ '(Z|[+-][0-9]{2}:[0-9]{2})$' then raise sqlstate 'PT400'; end if;
        session_date := (p_payload->>'session_date')::date;
        if session_date > (clock_timestamp() at time zone 'Africa/Abidjan')::date
            or session_date < '2000-01-01'
            or ((p_payload->>'observed_at')::timestamptz at time zone 'Africa/Abidjan')::date <> session_date
            or (p_payload->>'observed_at')::timestamptz > clock_timestamp() then raise sqlstate 'PT400'; end if;
        source_id := (p_payload->>'right_id')::uuid;
        select * into source_right from sirax_brvm_data.source_rights r where r.id = source_id
            and session_date between r.coverage_from and r.coverage_to
            and r.revoked_at is null and clock_timestamp() >= r.valid_from and clock_timestamp() < r.expires_at;
        if not found then raise sqlstate 'PT403'; end if;

        -- Hash normalized values, so formatting differences do not create another revision.
        input_fingerprint := sha256(convert_to(jsonb_build_array(
            (p_payload->>'close_xof')::numeric(18,4), (p_payload->>'composite_points')::numeric(18,4),
            (p_payload->>'close_change_percent')::numeric(12,4), (p_payload->>'index_change_percent')::numeric(12,4),
            (p_payload->>'volume')::numeric::bigint, p_payload->>'origin_url',
            extract(epoch from (p_payload->>'observed_at')::timestamptz))::text, 'UTF8'));
        insert into sirax_brvm_data.close_revisions as r (session_date, right_id, fingerprint, close_xof,
            composite_points, close_change_percent, index_change_percent, volume, origin_url, observed_at, contributor)
        values (session_date, source_id, input_fingerprint, (p_payload->>'close_xof')::numeric, (p_payload->>'composite_points')::numeric,
            (p_payload->>'close_change_percent')::numeric, (p_payload->>'index_change_percent')::numeric,
            (p_payload->>'volume')::numeric::bigint, p_payload->>'origin_url', (p_payload->>'observed_at')::timestamptz, actor)
        on conflict on constraint pilot_revision_identity do nothing returning r.id into subject;
        if subject is null then
            select r.id into subject from sirax_brvm_data.close_revisions r where r.right_id = source_id
                and r.session_date = (p_payload->>'session_date')::date and r.fingerprint = input_fingerprint;
            return jsonb_build_object('id', subject, 'unchanged', true);
        end if;
    when 'approve', 'publish', 'withdraw' then
        select * into revision from sirax_brvm_data.close_revisions r where r.id = (p_payload->>'id')::uuid;
        if not found then raise sqlstate 'PT404'; end if;
        if p_action in ('approve', 'publish') and not exists (
            select from sirax_brvm_data.source_rights r where r.id = revision.right_id and r.revoked_at is null
                and clock_timestamp() >= r.valid_from and clock_timestamp() < r.expires_at
        ) then raise sqlstate 'PT403'; end if;
        if p_action = 'approve' then
            if actor_role not in ('super_admin', 'reviewer') or actor = revision.contributor then raise sqlstate 'PT403'; end if;
            if revision.reviewer is not null then raise sqlstate 'PT409'; end if;
            update sirax_brvm_data.close_revisions set reviewer = actor, reviewed_at = clock_timestamp() where id = revision.id;
        else
            if actor_role not in ('super_admin', 'brvm_admin') then raise sqlstate 'PT403'; end if;
            select * into publication from sirax_brvm_data.close_publications p
                where p.session_date = revision.session_date and p.ended_at is null;
            if p_action = 'publish' and revision.reviewer is null then raise sqlstate 'PT409'; end if;
            if p_action = 'publish' and actor in (revision.contributor, revision.reviewer) then raise sqlstate 'PT403'; end if;
            if p_action = 'publish' and publication.revision_id = revision.id then
                return jsonb_build_object('id', publication.id, 'unchanged', true);
            end if;
            if publication.id is distinct from (p_payload->>'expected_publication_id')::uuid then raise sqlstate 'PT409'; end if;
            if p_action = 'withdraw' and publication.revision_id is distinct from revision.id then raise sqlstate 'PT409'; end if;
            update sirax_brvm_data.close_publications set ended_at = clock_timestamp() where id = publication.id;
            if p_action = 'publish' then
                insert into sirax_brvm_data.close_publications (session_date, revision_id, publisher)
                values (revision.session_date, revision.id, actor) returning id into subject;
            else
                subject := publication.id;
            end if;
        end if;
        subject := coalesce(subject, revision.id);
    else raise sqlstate 'PT400';
    end case;

    if subject is null then raise sqlstate 'PT404'; end if;
    insert into sirax_brvm_data.audit_events (actor, event, subject, reason, details)
        values (actor, p_action, subject, trim(p_reason), jsonb_strip_nulls(jsonb_build_object(
            'revisionId', revision.id, 'previousPublicationId', publication.id)));
    return jsonb_build_object('id', subject, 'unchanged', false);
exception
    when data_exception or check_violation or not_null_violation then raise sqlstate 'PT400' using message = 'Invalid pilot data';
end;
$$;

create function public.sirax_brvm_pilot_close()
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
begin
    perform set_config('response.headers', '[{"Cache-Control":"private, no-store"}]', true);
    return (select jsonb_strip_nulls(jsonb_build_object(
        'source', jsonb_build_object('name', s.source_name, 'url', r.origin_url),
        'reference', jsonb_build_object('date', r.session_date, 'timestamp', r.observed_at),
        'collectedAt', r.collected_at,
        'publishedAt', p.published_at,
        'publicationId', p.id,
        'session', 'closed', 'coverage', 'pilot',
        'indices', jsonb_build_object('BRVM Composite', jsonb_build_object(
            'date', r.session_date, 'level', r.composite_points, 'changePercent', r.index_change_percent)),
        'equities', jsonb_build_array(jsonb_build_object('symbol', 'SNTS', 'name', 'Sonatel',
            'quote', jsonb_build_object('date', r.session_date, 'price', r.close_xof,
                'changePercent', r.close_change_percent, 'volume', r.volume)))))
    from sirax_brvm_data.close_publications p
    join sirax_brvm_data.close_revisions r on r.id = p.revision_id
    join sirax_brvm_data.source_rights s on s.id = r.right_id
    cross join lateral (select nullif(current_setting('request.jwt.claims', true), '')::jsonb as claims) auth_context
    where claims->>'role' = 'authenticated'
        and sirax_brvm_admin.confirmed_user((claims->>'sub')::uuid)
        and p.ended_at is null and s.revoked_at is null
        and statement_timestamp() >= s.valid_from and statement_timestamp() < s.expires_at
    order by p.session_date desc limit 1);
end;
$$;

-- Transfer ownership without retaining CREATE on public for the runtime role.
grant create on schema public to sirax_brvm_admin_api;
alter function public.sirax_brvm_pilot_command(text, text, jsonb) owner to sirax_brvm_admin_api;
alter function public.sirax_brvm_pilot_close() owner to sirax_brvm_admin_api;
revoke create on schema public from sirax_brvm_admin_api;
revoke all on all tables in schema sirax_brvm_data from public, anon, authenticated, service_role;
revoke all on function public.sirax_brvm_pilot_command(text, text, jsonb), public.sirax_brvm_pilot_close()
    from public, anon, authenticated, service_role;
grant execute on function public.sirax_brvm_pilot_command(text, text, jsonb), public.sirax_brvm_pilot_close() to authenticated;

commit;
