-- Supabase CLI runs this file and records its migration version in one batch.

create role sirax_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create role sirax_transfer nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
-- The migration login needs both SET ROLE and the schema owner's DDL privileges on PostgreSQL 16+.
grant sirax_owner to current_user with set true, inherit true;
create schema sirax_private authorization sirax_owner;
revoke all on schema sirax_private from public, anon, authenticated, service_role;

create table sirax_private.contact_requests (
    id uuid primary key default gen_random_uuid(),
    created_at timestamptz not null default now(),
    locale text not null check (locale in ('fr', 'en')),
    name text not null check (char_length(name) <= 100 and name ~ '[^[:space:]]'),
    email text not null check (char_length(email) <= 254 and email ~ '[^[:space:]]'),
    subject text not null check (char_length(subject) <= 150 and subject ~ '[^[:space:]]'),
    message text not null check (char_length(message) <= 2000 and message ~ '[^[:space:]]')
);

create table sirax_private.consultation_requests (
    id uuid primary key default gen_random_uuid(),
    created_at timestamptz not null default now(),
    locale text not null check (locale in ('fr', 'en')),
    name text not null check (char_length(name) <= 100 and name ~ '[^[:space:]]'),
    email text not null check (char_length(email) <= 254 and email ~ '[^[:space:]]'),
    message text not null check (char_length(message) <= 2000 and message ~ '[^[:space:]]')
);

-- A request is a record for human review. It has no execution or payment state.
create table sirax_private.transfer_requests (
    id uuid primary key default gen_random_uuid(),
    created_at timestamptz not null default now(),
    user_id uuid not null references auth.users (id) on delete restrict,
    locale text not null check (locale in ('fr', 'en')),
    purpose text not null check (purpose in ('personal', 'studies', 'business', 'other'))
);

create index transfer_requests_user_id_idx on sirax_private.transfer_requests (user_id);

create table sirax_private.notification_logs (
    id uuid primary key default gen_random_uuid(),
    created_at timestamptz not null default now(),
    contact_request_id uuid references sirax_private.contact_requests (id) on delete restrict,
    consultation_request_id uuid references sirax_private.consultation_requests (id) on delete restrict,
    transfer_request_id uuid references sirax_private.transfer_requests (id) on delete restrict,
    state text not null default 'pending' check (state in ('pending', 'sent', 'failed')),
    constraint notification_exactly_one_request check (
        num_nonnulls(contact_request_id, consultation_request_id, transfer_request_id) = 1
    )
);

create index notification_contact_request_idx on sirax_private.notification_logs (contact_request_id)
    where contact_request_id is not null;
create index notification_consultation_request_idx on sirax_private.notification_logs (consultation_request_id)
    where consultation_request_id is not null;
create index notification_transfer_request_idx on sirax_private.notification_logs (transfer_request_id)
    where transfer_request_id is not null;

alter table sirax_private.contact_requests enable row level security;
alter table sirax_private.contact_requests force row level security;
alter table sirax_private.consultation_requests enable row level security;
alter table sirax_private.consultation_requests force row level security;
alter table sirax_private.transfer_requests enable row level security;
alter table sirax_private.transfer_requests force row level security;
alter table sirax_private.notification_logs enable row level security;
alter table sirax_private.notification_logs force row level security;

revoke all on all tables in schema sirax_private from public, anon, authenticated, service_role;

grant usage on schema sirax_private to sirax_transfer;
grant select, insert (user_id, locale, purpose) on sirax_private.transfer_requests to sirax_transfer;

-- The SQL role can set this value itself. Only a trusted server may hold its credentials.
create policy transfer_read_own on sirax_private.transfer_requests
    for select to sirax_transfer
    using (user_id = nullif(current_setting('sirax.user_id', true), '')::uuid);

create policy transfer_insert_own on sirax_private.transfer_requests
    for insert to sirax_transfer
    with check (user_id = nullif(current_setting('sirax.user_id', true), '')::uuid);

alter table sirax_private.contact_requests owner to sirax_owner;
alter table sirax_private.consultation_requests owner to sirax_owner;
alter table sirax_private.transfer_requests owner to sirax_owner;
alter table sirax_private.notification_logs owner to sirax_owner;
