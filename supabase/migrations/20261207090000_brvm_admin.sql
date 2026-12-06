-- Controlled BRVM installation. The production workflow requires an explicit schema dispatch.
begin;
create role sirax_brvm_admin_api nologin noinherit nobypassrls;
create role sirax_brvm_admin_edge nologin noinherit nobypassrls;
grant sirax_brvm_admin_api to current_user with set true, inherit true;
create schema sirax_brvm_admin;
revoke all on schema sirax_brvm_admin from public, anon, authenticated, service_role;
grant usage, create on schema sirax_brvm_admin to sirax_brvm_admin_api;
grant usage on schema sirax_brvm_admin to sirax_brvm_admin_edge;

create table sirax_brvm_admin.memberships (
    user_id uuid primary key references auth.users(id) on delete restrict,
    role_code text not null check (role_code in ('super_admin', 'brvm_admin', 'editor', 'reviewer')),
    state text not null check (state in ('active', 'suspended', 'revoked')),
    version integer not null check (version >= 1),
    sessions_after timestamptz,
    changed_at timestamptz not null default clock_timestamp()
);
create table sirax_brvm_admin.audit_events (
    id uuid primary key default gen_random_uuid(),
    occurred_at timestamptz not null default clock_timestamp(),
    actor_user_id uuid,
    operator_reference text,
    action text not null check (action in ('grant', 'suspend', 'revoke', 'initialize', 'emergency_suspend', 'recover')),
    target_user_id uuid not null,
    before_value jsonb,
    after_value jsonb not null,
    reason text not null check (length(btrim(reason)) between 1 and 240),
    check (num_nonnulls(actor_user_id, operator_reference) = 1)
);
create index brvm_audit_recent on sirax_brvm_admin.audit_events (occurred_at desc, id desc);
alter table sirax_brvm_admin.memberships enable row level security;
alter table sirax_brvm_admin.memberships force row level security;
alter table sirax_brvm_admin.audit_events enable row level security;
alter table sirax_brvm_admin.audit_events force row level security;
revoke all on all tables in schema sirax_brvm_admin from public, anon, authenticated, service_role;
grant select, insert, update on sirax_brvm_admin.memberships to sirax_brvm_admin_api;
grant select, insert on sirax_brvm_admin.audit_events to sirax_brvm_admin_api;
create policy brvm_memberships_api on sirax_brvm_admin.memberships
    for all to sirax_brvm_admin_api using (true) with check (true);
create policy brvm_audit_read on sirax_brvm_admin.audit_events
    for select to sirax_brvm_admin_api using (true);
create policy brvm_audit_append on sirax_brvm_admin.audit_events
    for insert to sirax_brvm_admin_api with check (true);

-- Owned by the migration operator. Only these boolean checks cross into managed Auth.
create function sirax_brvm_admin.confirmed_user(p_user uuid, p_require_totp boolean default false)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
    select exists (select from auth.users u where u.id = p_user
        and u.email_confirmed_at is not null and u.deleted_at is null
        and u.is_anonymous is false and (u.banned_until is null or u.banned_until <= statement_timestamp())
        and (not p_require_totp or exists (select from auth.mfa_factors f where f.user_id = u.id
            and f.status::text = 'verified' and f.factor_type::text = 'totp')));
$$;
create function sirax_brvm_admin.valid_session(p_user uuid, p_session uuid, p_after timestamptz default null)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
    select sirax_brvm_admin.confirmed_user(p_user)
        and exists (select from auth.sessions s join auth.mfa_factors f
                on f.id = s.factor_id and f.user_id = s.user_id
            where s.id = p_session and s.user_id = p_user
            and s.aal::text = 'aal2' and (s.not_after is null or s.not_after > statement_timestamp())
            and (p_after is null or s.created_at > p_after)
            and f.status::text = 'verified' and f.factor_type::text = 'totp');
$$;
create function sirax_brvm_admin.record_membership(
    p_target uuid, p_role text, p_state text, p_action text, p_reason text,
    p_actor uuid, p_operator text
) returns jsonb language plpgsql set search_path = pg_catalog as $$
declare
    previous sirax_brvm_admin.memberships%rowtype;
    changed sirax_brvm_admin.memberships%rowtype;
begin
    select * into previous from sirax_brvm_admin.memberships where user_id = p_target;
    insert into sirax_brvm_admin.memberships as current_access (user_id, role_code, state, version, sessions_after)
    values (p_target, p_role, p_state, 1, case when p_state <> 'active' then clock_timestamp() end)
    on conflict (user_id) do update set role_code = excluded.role_code, state = excluded.state,
        version = current_access.version + 1, changed_at = clock_timestamp(),
        sessions_after = coalesce(excluded.sessions_after, current_access.sessions_after)
    returning * into changed;
    begin
        insert into sirax_brvm_admin.audit_events
            (actor_user_id, operator_reference, action, target_user_id, before_value, after_value, reason)
        values (p_actor, p_operator, p_action, p_target, to_jsonb(previous), to_jsonb(changed), btrim(p_reason));
    exception when others then
        raise sqlstate 'PT507' using message = 'Administrative audit write failed';
    end;
    return to_jsonb(changed);
end;
$$;
revoke all on all functions in schema sirax_brvm_admin from public, anon, authenticated, service_role;
grant execute on all functions in schema sirax_brvm_admin to sirax_brvm_admin_api;

create function sirax_brvm_admin.sirax_brvm_admin_command(
    p_actor uuid, p_session uuid, p_action text, p_target uuid default null,
    p_role text default null, p_version integer default null, p_reason text default null
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
    actor sirax_brvm_admin.memberships%rowtype;
    target sirax_brvm_admin.memberships%rowtype;
    next_role text;
    next_state text;
begin
    if p_action is null or p_action not in ('access', 'memberships', 'audit', 'grant', 'suspend', 'revoke') then
        raise sqlstate 'PT400';
    end if;
    if p_action in ('grant', 'suspend', 'revoke') then
        perform pg_advisory_xact_lock(4984853, 1);
    end if;
    select * into actor from sirax_brvm_admin.memberships where user_id = p_actor and state = 'active';
    if not found or not sirax_brvm_admin.valid_session(p_actor, p_session, actor.sessions_after) then
        raise sqlstate 'PT403';
    end if;
    if p_action = 'access' then return jsonb_build_object('role', actor.role_code); end if;
    if actor.role_code <> 'super_admin' then raise sqlstate 'PT403'; end if;
    if p_action = 'memberships' then
        return (select coalesce(jsonb_agg(to_jsonb(m) order by m.changed_at desc, m.user_id), '[]'::jsonb)
            from (select * from sirax_brvm_admin.memberships order by changed_at desc, user_id limit 50) m);
    end if;
    if p_action = 'audit' then
        return (select coalesce(jsonb_agg(to_jsonb(e) order by e.occurred_at desc, e.id desc), '[]'::jsonb)
            from (select * from sirax_brvm_admin.audit_events order by occurred_at desc, id desc limit 50) e);
    end if;

    if p_target = p_actor then raise sqlstate 'PT403'; end if;
    if p_target is null or p_version is null or p_version < 0 or p_reason is null
        or length(btrim(p_reason)) not between 1 and 240 then raise sqlstate 'PT400'; end if;
    select * into target from sirax_brvm_admin.memberships where user_id = p_target;
    if coalesce(target.version, 0) <> p_version then raise sqlstate 'PT409'; end if;
    if target.state = 'suspended' then raise sqlstate 'PT409'; end if;
    if p_action = 'grant' then
        if p_role is null or p_role not in ('super_admin', 'brvm_admin', 'editor', 'reviewer') then raise sqlstate 'PT400'; end if;
        if not sirax_brvm_admin.confirmed_user(p_target, p_role = 'super_admin') then raise sqlstate 'PT400'; end if;
        next_role := p_role;
        next_state := 'active';
    else
        if target.user_id is null then raise sqlstate 'PT404'; end if;
        next_role := target.role_code;
        next_state := case p_action when 'suspend' then 'suspended' else 'revoked' end;
    end if;
    if target.role_code = next_role and target.state = next_state then raise sqlstate 'PT409'; end if;
    if target.role_code = 'super_admin' and target.state = 'active'
        and (next_role <> 'super_admin' or next_state <> 'active')
        and not exists (select from sirax_brvm_admin.memberships
            where role_code = 'super_admin' and state = 'active' and user_id <> p_target
            and sirax_brvm_admin.confirmed_user(user_id, true)) then
        raise sqlstate 'PT409';
    end if;
    return sirax_brvm_admin.record_membership(p_target, next_role, next_state, p_action, p_reason, p_actor, null);
end;
$$;
alter function sirax_brvm_admin.sirax_brvm_admin_command(uuid, uuid, text, uuid, text, integer, text) owner to sirax_brvm_admin_api;
revoke all on function sirax_brvm_admin.sirax_brvm_admin_command(uuid, uuid, text, uuid, text, integer, text) from public, anon, authenticated, service_role;
grant execute on function sirax_brvm_admin.sirax_brvm_admin_command(uuid, uuid, text, uuid, text, integer, text) to sirax_brvm_admin_edge;

create function sirax_brvm_admin.operate_membership(
    p_action text, p_target uuid, p_session uuid, p_reference text, p_reason text
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
    target sirax_brvm_admin.memberships%rowtype;
    next_role text;
    next_state text;
begin
    if p_target is null or p_reference is null or length(btrim(p_reference)) not between 1 and 120
        or p_reason is null or length(btrim(p_reason)) not between 1 and 240 then raise sqlstate 'PT400'; end if;
    perform pg_advisory_xact_lock(4984853, 1);
    select * into target from sirax_brvm_admin.memberships where user_id = p_target;
    if p_action = 'initialize' then
        if exists (select from sirax_brvm_admin.memberships)
            or exists (select from sirax_brvm_admin.audit_events where action = 'initialize') then raise sqlstate 'PT409'; end if;
        if not sirax_brvm_admin.valid_session(p_target, p_session) then raise sqlstate 'PT403'; end if;
        next_role := 'super_admin';
        next_state := 'active';
    elsif p_action = 'emergency_suspend' then
        if target.state is distinct from 'active' then raise sqlstate 'PT409'; end if;
        next_role := target.role_code;
        next_state := 'suspended';
    elsif p_action = 'recover' then
        if target.state is distinct from 'suspended' then raise sqlstate 'PT409'; end if;
        if not sirax_brvm_admin.valid_session(p_target, p_session, target.sessions_after) then raise sqlstate 'PT403'; end if;
        next_role := target.role_code;
        next_state := 'active';
    else
        raise sqlstate 'PT400';
    end if;
    return sirax_brvm_admin.record_membership(p_target, next_role, next_state, p_action,
        p_reason, null, session_user || ' / ' || btrim(p_reference));
end;
$$;
alter function sirax_brvm_admin.operate_membership(text, uuid, uuid, text, text) owner to sirax_brvm_admin_api;
revoke all on function sirax_brvm_admin.operate_membership(text, uuid, uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function sirax_brvm_admin.operate_membership(text, uuid, uuid, text, text) to current_user;
revoke create on schema sirax_brvm_admin from sirax_brvm_admin_api;
commit;
