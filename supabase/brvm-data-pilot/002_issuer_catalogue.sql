-- Candidate catalogue. Apply only to an explicitly isolated database after BRVM Phase 3A.
begin;
create schema sirax_brvm_catalogue authorization sirax_brvm_admin_api;
revoke all on schema sirax_brvm_catalogue from public, anon, authenticated, service_role;
grant create on schema public to sirax_brvm_admin_api;
set local role sirax_brvm_admin_api;

create table sirax_brvm_catalogue.issuers (
  id uuid primary key default gen_random_uuid(), symbol text unique not null check (symbol ~ '^[A-Z0-9]{1,16}$')
);
create table sirax_brvm_catalogue.rights (
  id uuid primary key default gen_random_uuid(), source text not null check (source ~ '^https://(www\.)?brvm\.org/'),
  reference text not null check (length(btrim(reference)) between 1 and 240),
  expires_at timestamptz not null, revoked_at timestamptz, created_by uuid not null
);
create table sirax_brvm_catalogue.revisions (
  id uuid primary key default gen_random_uuid(), right_id uuid not null references sirax_brvm_catalogue.rights,
  base_revision uuid references sirax_brvm_catalogue.revisions,
  observed_on date not null, created_at timestamptz not null default statement_timestamp(), created_by uuid not null,
  approved_by uuid, published_by uuid, published_at timestamptz, withdrawn_at timestamptz,
  check (approved_by is null or approved_by <> created_by),
  check (published_by is null or (approved_by is not null and published_by <> created_by and published_by <> approved_by))
);
create unique index one_live_revision on sirax_brvm_catalogue.revisions ((true))
  where published_at is not null and withdrawn_at is null;
create table sirax_brvm_catalogue.entries (
  revision_id uuid not null references sirax_brvm_catalogue.revisions,
  issuer_id uuid not null references sirax_brvm_catalogue.issuers,
  name text not null check (length(btrim(name)) between 1 and 180),
  country text not null check (country in ('BJ','BF','CI','GW','ML','NE','SN','TG')),
  sector text not null check (sector in ('CB','CD','FIN','ENE','IND','SPU','TEL')),
  segment text not null check (segment in ('P','M','C')),
  status text not null check (status in ('listed','suspended','delisted','unverified')),
  aliases text[] not null default '{}', listing_date date, status_since date,
  session_status text check (session_status = 'not_quoted'),
  detail_source text check (detail_source ~ '^https://(www\.)?brvm\.org/'),
  website text check (website ~ '^https://[^[:space:]]+$'),
  website_source text check (website_source ~ '^https://(www\.)?brvm\.org/'),
  overview_fr text check (length(overview_fr) <= 1600), overview_en text check (length(overview_en) <= 1600),
  archive text check (archive ~ '^https://(www\.)?brvm\.org/'),
  check (website is null or website_source is not null),
  check ((listing_date is null and status_since is null) or detail_source is not null),
  check ((overview_fr is null) = (overview_en is null)),
  check (overview_fr is null or detail_source is not null),
  primary key (revision_id, issuer_id)
);
create table sirax_brvm_catalogue.audit (
  id bigint generated always as identity primary key, actor uuid not null,
  action text not null, subject uuid, reason text not null, recorded_at timestamptz not null default statement_timestamp()
);
alter table sirax_brvm_catalogue.issuers enable row level security;
alter table sirax_brvm_catalogue.rights enable row level security;
alter table sirax_brvm_catalogue.revisions enable row level security;
alter table sirax_brvm_catalogue.entries enable row level security;
alter table sirax_brvm_catalogue.audit enable row level security;
alter table sirax_brvm_catalogue.audit force row level security;
create policy catalogue_audit_read on sirax_brvm_catalogue.audit for select to sirax_brvm_admin_api using (true);
create policy catalogue_audit_append on sirax_brvm_catalogue.audit for insert to sirax_brvm_admin_api with check (true);
revoke all on all tables in schema sirax_brvm_catalogue from public, anon, authenticated, service_role;

create function sirax_brvm_catalogue.current_entries()
returns table (symbol text, data jsonb)
language sql stable security invoker set search_path = pg_catalog as $$
  select i.symbol, jsonb_strip_nulls(jsonb_build_object(
    'id', i.id, 'symbol', i.symbol, 'name', e.name, 'country', e.country, 'sector', e.sector,
    'segment', e.segment, 'status', e.status, 'aliases', e.aliases, 'listingDate', e.listing_date,
    'statusSince', e.status_since, 'sessionStatus', e.session_status, 'source', r.source,
    'observedOn', v.observed_on, 'detailSource', e.detail_source, 'website', e.website,
    'websiteSource', e.website_source, 'overview', case when e.overview_fr is not null
      then jsonb_build_object('fr',e.overview_fr,'en',e.overview_en) end, 'archive', e.archive))
  from sirax_brvm_catalogue.revisions v
  join sirax_brvm_catalogue.rights r on r.id=v.right_id
  join sirax_brvm_catalogue.entries e on e.revision_id=v.id
  join sirax_brvm_catalogue.issuers i on i.id=e.issuer_id
  where v.published_at is not null and v.withdrawn_at is null
    and r.revoked_at is null and r.expires_at > statement_timestamp()
$$;
revoke execute on function sirax_brvm_catalogue.current_entries() from public, anon, authenticated, service_role;

create function public.sirax_brvm_catalogue_list(p_query text default '',p_sector text default '',p_segment text default '',
  p_status text default '',p_offset integer default 0,p_limit integer default 20)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare c jsonb := nullif(current_setting('request.jwt.claims',true),'')::jsonb;
begin
  if c->>'role' is distinct from 'authenticated' or
     not sirax_brvm_admin.confirmed_user((c->>'sub')::uuid) then raise sqlstate 'PT403'; end if;
  if not coalesce(p_offset between 0 and 10000 and p_limit between 1 and 50 and length(p_query)<=120,false)
    then raise sqlstate 'PT400'; end if;
  perform set_config('response.headers','[{"Cache-Control":"private, no-store"}]',true);
  return coalesce((select jsonb_agg(d.data order by d.symbol) from (
    select * from sirax_brvm_catalogue.current_entries() e
    where (p_sector='' or data->>'sector'=p_sector) and (p_segment='' or data->>'segment'=p_segment)
      and (p_status='' or data->>'status'=p_status)
      and (p_query='' or strpos(translate(lower(symbol || ' ' || (data->>'name') || ' ' || (data->>'aliases')),
        'àâäçéèêëîïôöùûüÿÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸ','aaaceeeeiioouuuyaaaceeeeiioouuuy'),
        translate(lower(btrim(p_query)),'àâäçéèêëîïôöùûüÿÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸ','aaaceeeeiioouuuyaaaceeeeiioouuuy'))>0)
    order by symbol offset p_offset limit p_limit) d), '[]'::jsonb);
end;
$$;

create function public.sirax_brvm_catalogue_company(p_symbol text,p_section text default 'presentation')
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare c jsonb := nullif(current_setting('request.jwt.claims',true),'')::jsonb; result jsonb;
begin
  if c->>'role' is distinct from 'authenticated' or
     not sirax_brvm_admin.confirmed_user((c->>'sub')::uuid) then raise sqlstate 'PT403'; end if;
  if not coalesce(p_symbol ~ '^[A-Z0-9]{1,16}$' and p_section in ('presentation','market','financials','documents'),false)
    then raise sqlstate 'PT400'; end if;
  perform set_config('response.headers','[{"Cache-Control":"private, no-store"}]',true);
  select data into result from sirax_brvm_catalogue.current_entries() where symbol=p_symbol;
  if result is null then return null; end if;
  return case p_section
    when 'presentation' then result - 'archive'
    when 'documents' then jsonb_strip_nulls(jsonb_build_object('symbol', result->'symbol','archive',result->'archive'))
    when 'market' then jsonb_strip_nulls(jsonb_build_object('symbol',result->'symbol','status',result->'status','sessionStatus',result->'sessionStatus','observedOn',result->'observedOn'))
    else jsonb_strip_nulls(jsonb_build_object('symbol',result->'symbol')) end;
end;
$$;

create function public.sirax_brvm_catalogue_command(p_action text,p_reason text,p_payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare c jsonb := nullif(current_setting('request.jwt.claims',true),'')::jsonb;
  actor uuid; actor_role text; subject uuid; right_row sirax_brvm_catalogue.rights%rowtype;
  revision sirax_brvm_catalogue.revisions%rowtype; current_id uuid; observed date;
begin
  if c->>'role' is distinct from 'authenticated' or c->>'aal' is distinct from 'aal2' then raise sqlstate 'PT403'; end if;
  actor := (c->>'sub')::uuid;
  perform pg_advisory_xact_lock(4984853,1);
  select m.role_code into actor_role from sirax_brvm_admin.memberships m
    where m.user_id=actor and m.state='active' and sirax_brvm_admin.valid_session(actor,(c->>'session_id')::uuid,m.sessions_after);
  if not found then raise sqlstate 'PT403'; end if;
  if p_action='read' then
    perform set_config('response.headers','[{"Cache-Control":"private, no-store"}]',true);
    return jsonb_build_object(
      'rights',coalesce((select jsonb_agg(to_jsonb(r) order by r.expires_at desc) from
        (select * from sirax_brvm_catalogue.rights order by expires_at desc limit 50) r),'[]'::jsonb),
      'revisions',coalesce((select jsonb_agg(to_jsonb(v) || jsonb_build_object('count',(select count(*) from sirax_brvm_catalogue.entries e where e.revision_id=v.id))
        order by v.created_at desc) from (select * from sirax_brvm_catalogue.revisions order by created_at desc limit 50) v),'[]'::jsonb),
      'audit',coalesce((select jsonb_agg(to_jsonb(a) order by a.id desc) from
        (select * from sirax_brvm_catalogue.audit order by id desc limit 50) a),'[]'::jsonb));
  end if;
  if p_action='review' then
    subject := (p_payload->>'id')::uuid;
    return coalesce((select jsonb_agg(to_jsonb(e) || jsonb_build_object('symbol',i.symbol) order by i.symbol)
      from sirax_brvm_catalogue.entries e join sirax_brvm_catalogue.issuers i on i.id=e.issuer_id where e.revision_id=subject),'[]'::jsonb);
  end if;
  if not coalesce(length(btrim(p_reason)) between 1 and 240,false) then raise sqlstate 'PT400'; end if;
  select id into current_id from sirax_brvm_catalogue.revisions where published_at is not null and withdrawn_at is null;
  case p_action
    when 'register_right' then
      if actor_role <> 'super_admin' then raise sqlstate 'PT403'; end if;
      if (p_payload->>'expiresAt')::timestamptz <= statement_timestamp() then raise sqlstate 'PT400'; end if;
      insert into sirax_brvm_catalogue.rights(source,reference,expires_at,created_by)
        values (p_payload->>'source',p_payload->>'reference',(p_payload->>'expiresAt')::timestamptz,actor) returning id into subject;
    when 'revoke_right' then
      if actor_role <> 'super_admin' then raise sqlstate 'PT403'; end if;
      update sirax_brvm_catalogue.rights set revoked_at=statement_timestamp() where id=(p_payload->>'id')::uuid and revoked_at is null returning id into subject;
      if not found then raise sqlstate 'PT409'; end if;
    when 'draft' then
      if actor_role not in ('editor','super_admin') then raise sqlstate 'PT403'; end if;
      select * into right_row from sirax_brvm_catalogue.rights where id=(p_payload->>'rightId')::uuid;
      if not found or right_row.revoked_at is not null or right_row.expires_at<=statement_timestamp() then raise sqlstate 'PT409'; end if;
      observed := (p_payload->>'observedOn')::date;
      if observed > (statement_timestamp() at time zone 'UTC')::date or
         jsonb_typeof(p_payload->'records') is distinct from 'array' or jsonb_array_length(p_payload->'records') not between 1 and 200
        then raise sqlstate 'PT400'; end if;
      if exists(select 1 from jsonb_to_recordset(p_payload->'records') as r(symbol text,"sessionStatus" text,"statusSince" date,"listingDate" date)
        where r."statusSince">observed or r."listingDate">observed or r.symbol is null) then raise sqlstate 'PT400'; end if;
      if not exists(select 1 from jsonb_array_elements(p_payload->'records') e where e->>'symbol'='SNTS') then raise sqlstate 'PT400'; end if;
      insert into sirax_brvm_catalogue.revisions(right_id,base_revision,observed_on,created_by)
        values (right_row.id,current_id,observed,actor) returning id into subject;
      insert into sirax_brvm_catalogue.issuers(symbol)
        select distinct symbol from jsonb_to_recordset(p_payload->'records') as r(symbol text) on conflict do nothing;
      insert into sirax_brvm_catalogue.entries(revision_id,issuer_id,name,country,sector,segment,status,aliases,listing_date,status_since,
        session_status,detail_source,website,website_source,overview_fr,overview_en,archive)
      select subject,i.id,r.name,r.country,r.sector,r.segment,r.status,coalesce(r.aliases,'{}'),r."listingDate",r."statusSince",
        r."sessionStatus",r."detailSource",r.website,r."websiteSource",r.overview->>'fr',r.overview->>'en',r.archive
      from jsonb_to_recordset(p_payload->'records') as r(symbol text,name text,country text,sector text,segment text,status text,aliases text[],
        "listingDate" date,"statusSince" date,"sessionStatus" text,"detailSource" text,website text,"websiteSource" text,overview jsonb,archive text)
      join sirax_brvm_catalogue.issuers i on i.symbol=r.symbol;
    when 'approve', 'publish', 'withdraw' then
      subject := (p_payload->>'id')::uuid;
      select * into revision from sirax_brvm_catalogue.revisions where id=subject;
      if not found or revision.withdrawn_at is not null then raise sqlstate 'PT409'; end if;
      if p_action='withdraw' then
        if actor_role not in ('brvm_admin','super_admin') then raise sqlstate 'PT403'; end if;
        if subject is distinct from current_id then raise sqlstate 'PT409'; end if;
        update sirax_brvm_catalogue.revisions set withdrawn_at=statement_timestamp() where id=subject;
      else
        select * into right_row from sirax_brvm_catalogue.rights where id=revision.right_id;
        if right_row.revoked_at is not null or right_row.expires_at<=statement_timestamp() or revision.published_at is not null
          or revision.base_revision is distinct from current_id then raise sqlstate 'PT409'; end if;
        if p_action='approve' then
          if actor_role not in ('reviewer','super_admin') or revision.created_by=actor then raise sqlstate 'PT403'; end if;
          if revision.approved_by is not null then raise sqlstate 'PT409'; end if;
          update sirax_brvm_catalogue.revisions set approved_by=actor where id=subject;
        else
          if actor_role not in ('brvm_admin','super_admin') or actor in (revision.created_by,revision.approved_by) then raise sqlstate 'PT403'; end if;
          if revision.approved_by is null then raise sqlstate 'PT409'; end if;
          update sirax_brvm_catalogue.revisions set withdrawn_at=statement_timestamp() where id=current_id;
          update sirax_brvm_catalogue.revisions set published_at=statement_timestamp(),published_by=actor where id=subject;
        end if;
      end if;
    else raise sqlstate 'PT400';
  end case;
  insert into sirax_brvm_catalogue.audit(actor,action,subject,reason) values (actor,p_action,subject,btrim(p_reason));
  return jsonb_build_object('id',subject);
exception when data_exception or integrity_constraint_violation then
  raise sqlstate 'PT400' using message='Invalid catalogue data';
end;
$$;

reset role;
revoke create on schema public from sirax_brvm_admin_api;
revoke execute on function public.sirax_brvm_catalogue_list(text,text,text,text,integer,integer),
  public.sirax_brvm_catalogue_company(text,text), public.sirax_brvm_catalogue_command(text,text,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.sirax_brvm_catalogue_list(text,text,text,text,integer,integer),
  public.sirax_brvm_catalogue_company(text,text), public.sirax_brvm_catalogue_command(text,text,jsonb) to authenticated;
commit;
