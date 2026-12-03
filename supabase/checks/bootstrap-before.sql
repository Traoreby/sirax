with preflight as (
  select current_setting('server_version') as postgres_version,
         to_regnamespace('sirax_private') is null as no_sirax_schema,
         not exists (select from pg_roles where rolname in ('sirax_owner', 'sirax_transfer')) as no_sirax_roles,
         not exists (select from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'f', 'm')) as public_empty,
         not exists (select from pg_namespace where nspname not like 'pg\_%'
           and nspname not in ('information_schema','auth','extensions','graphql','graphql_public','pgbouncer',
             'public','realtime','storage','vault','supabase_migrations')) as no_other_application_schema,
         not exists (select from auth.users) as auth_empty,
         not exists (select from storage.buckets) and not exists (select from storage.objects) as storage_empty,
         exists (select from pg_roles where rolname = 'postgres' and rolcreaterole)
           and has_database_privilege('postgres', current_database(), 'CREATE')
           and has_schema_privilege('postgres', 'auth', 'USAGE')
           and has_column_privilege('postgres', 'auth.users', 'id', 'REFERENCES') as migration_permissions
)
select *, no_sirax_schema and no_sirax_roles and public_empty and no_other_application_schema and auth_empty and storage_empty
  and migration_permissions and current_setting('server_version_num')::integer >= 160000 as ready
from preflight;
