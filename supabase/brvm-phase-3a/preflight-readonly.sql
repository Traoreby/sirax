-- Read-only metadata check. Run as the migration operator on the explicitly approved project.
-- The project reference is established by the dashboard URL, not by PostgreSQL's database name.
with required_auth_columns(relation_name, column_name, needs_reference) as (
    values
        ('users', 'id', true), ('users', 'email_confirmed_at', false), ('users', 'banned_until', false),
        ('users', 'deleted_at', false), ('users', 'is_anonymous', false),
        ('sessions', 'id', false), ('sessions', 'user_id', false), ('sessions', 'aal', false),
        ('sessions', 'not_after', false), ('sessions', 'created_at', false), ('sessions', 'factor_id', false),
        ('mfa_factors', 'id', false), ('mfa_factors', 'user_id', false), ('mfa_factors', 'status', false),
        ('mfa_factors', 'factor_type', false)
), checks as (
    select r.relation_name, r.column_name,
        coalesce(has_column_privilege(current_user, c.oid, a.attnum, 'SELECT'), false)
            and (not r.needs_reference or coalesce(has_column_privilege(current_user, c.oid, a.attnum, 'REFERENCES'), false)) as ready
    from required_auth_columns r
    left join pg_catalog.pg_namespace n on n.nspname = 'auth'
    left join pg_catalog.pg_class c on c.relnamespace = n.oid and c.relname = r.relation_name
    left join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attname = r.column_name and not a.attisdropped
), collisions(object_name, present) as (
    values
        ('schema sirax_brvm_admin', to_regnamespace('sirax_brvm_admin') is not null),
        ('role sirax_brvm_admin_api', to_regrole('sirax_brvm_admin_api') is not null),
        ('role sirax_brvm_admin_edge', to_regrole('sirax_brvm_admin_edge') is not null),
        ('function public.sirax_brvm_admin_command', exists (
            select from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'sirax_brvm_admin_command'
        ))
)
select current_user as migration_role,
    current_setting('server_version_num')::integer as server_version_num,
    current_setting('server_version_num')::integer >= 160000 as postgres_16_or_newer,
    (select rolcreaterole or rolsuper from pg_catalog.pg_roles where rolname = current_user) as can_create_role,
    has_database_privilege(current_database(), 'CREATE') as can_create_schema,
    has_schema_privilege('auth', 'USAGE') as can_access_auth,
    (select not bool_or(present) from collisions) as no_candidate_objects,
    (select coalesce(jsonb_agg(object_name order by object_name) filter (where present), '[]'::jsonb)
        from collisions) as candidate_objects,
    (select coalesce(jsonb_agg(relation_name || '.' || column_name order by relation_name, column_name),
        '[]'::jsonb) from checks where not ready) as missing_auth_columns_or_privileges;
