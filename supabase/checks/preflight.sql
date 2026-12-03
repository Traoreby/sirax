-- SIRAX Production: ntonjvdvgrmqbzlcrlqy (https://ntonjvdvgrmqbzlcrlqy.supabase.co).
-- Verify the project reference in the connection settings before running as the migration login.
-- PostgreSQL's database name alone cannot establish the Supabase project reference.
-- The SQL Editor can use a different login than the deployment pipeline.
begin read only;

select current_database() as database_name,
       current_user as migration_role,
       current_setting('server_version') as postgres_version,
       has_database_privilege(current_user, current_database(), 'CREATE') as can_create_schema,
       case when to_regclass('auth.users') is not null
            then has_schema_privilege(current_user, 'auth', 'USAGE')
                 and has_column_privilege(current_user, 'auth.users', 'id', 'REFERENCES')
            else false end as can_reference_auth_users,
       to_regnamespace('sirax_private') is not null as sirax_schema_exists,
       to_regclass('supabase_migrations.schema_migrations') is not null as migration_history_exists;

select rolname, rolcanlogin, rolcreaterole, rolsuper, rolbypassrls
from pg_roles
where rolname in (current_user, 'sirax_owner', 'sirax_transfer')
order by rolname;

select n.nspname as schema_name, c.relname as table_name,
       pg_get_userbyid(c.relowner) as table_owner,
       c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p') and n.nspname in ('public', 'sirax_private')
order by n.nspname, c.relname;

select policyname, tablename, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'sirax_private'
order by tablename, policyname;

select conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = to_regclass('sirax_private.transfer_requests')
  and contype = 'f';

rollback;
