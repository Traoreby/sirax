#!/usr/bin/env bash
set -euo pipefail

bin=$(pg_config --bindir)
scratch=$(mktemp -d "$RUNNER_TEMP/sirax-postgres.XXXXXX")
trap '"$bin/pg_ctl" -D "$scratch/data" -m fast -w stop; rm -rf -- "$scratch"' EXIT
"$bin/initdb" -D "$scratch/data" --no-locale -A trust > /dev/null
"$bin/pg_ctl" -D "$scratch/data" -o "-h '' -k '$scratch'" -l "$scratch/postgres.log" -w start

export PGHOST="$scratch" PGDATABASE=postgres
psql -X -v ON_ERROR_STOP=1 <<'SQL'
create role sirax_rehearsal createrole;
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create table auth.users(id uuid primary key);
grant create on database postgres to sirax_rehearsal;
grant usage on schema auth to sirax_rehearsal;
grant references (id) on auth.users to sirax_rehearsal;
SQL
psql -X -v ON_ERROR_STOP=1 -1 -c 'set role sirax_rehearsal' -f "supabase/migrations/$INITIAL_MIGRATION"
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
  if (select count(*) from pg_class where relnamespace = 'sirax_private'::regnamespace
       and relkind = 'r' and relrowsecurity and relforcerowsecurity
       and pg_get_userbyid(relowner) = 'sirax_owner') <> 4 then
    raise exception 'La répétition ne retrouve pas les quatre tables sous RLS forcée';
  end if;
end $$;
SQL
echo 'Répétition PostgreSQL réussie sous un rôle de migration non superutilisateur.'
