with checks as (
  select exists (select from supabase_migrations.schema_migrations where version = '20261203000000') as migration_recorded,
         exists (select from pg_namespace where nspname = 'sirax_private' and pg_get_userbyid(nspowner) = 'sirax_owner') as schema_owned,
         (select count(*) = 2 from pg_roles where rolname in ('sirax_owner', 'sirax_transfer')
           and not (rolcanlogin or rolsuper or rolbypassrls)) as roles_restricted,
         (select count(*) = 4 and bool_and(relrowsecurity and relforcerowsecurity and pg_get_userbyid(relowner) = 'sirax_owner')
          from pg_class where relnamespace = to_regnamespace('sirax_private') and relkind = 'r'
          and relname in ('contact_requests', 'consultation_requests', 'transfer_requests', 'notification_logs')) as four_tables_under_forced_rls,
         (select count(*) = 2 and bool_and(roles = array['sirax_transfer']::name[])
          from pg_policies where schemaname = 'sirax_private' and tablename = 'transfer_requests' and (
            (policyname = 'transfer_read_own' and cmd = 'SELECT' and qual like '%sirax.user_id%') or
            (policyname = 'transfer_insert_own' and cmd = 'INSERT' and with_check like '%sirax.user_id%')
          )) as transfer_policies_present,
         exists (select from pg_constraint where conrelid = to_regclass('sirax_private.transfer_requests')
           and contype = 'f' and confrelid = to_regclass('auth.users')) as auth_reference_present
)
select *, migration_recorded and schema_owned and roles_restricted and four_tables_under_forced_rls
  and transfer_policies_present and auth_reference_present as verified
from checks;
