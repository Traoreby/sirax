-- Run on the separately confirmed project after the BRVM migration.
with routines as (
    select p.oid, p.proname, pg_get_userbyid(p.proowner) as owner, p.prosecdef, p.proconfig, p.proacl, p.proowner
    from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'sirax_brvm_admin'
), brvm_tables as (
    select c.relname, c.relowner, c.relrowsecurity, c.relforcerowsecurity, c.oid
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'sirax_brvm_admin' and c.relkind = 'r'
), roles as (
    select oid, rolname, rolcanlogin, rolbypassrls, rolinherit
    from pg_catalog.pg_roles where rolname in ('sirax_brvm_admin_api', 'sirax_brvm_admin_edge')
)
select
    (select pg_get_userbyid(nspowner) from pg_catalog.pg_namespace where nspname = 'sirax_brvm_admin') as schema_owner,
    (select bool_or(has_schema_privilege(r.name, n.oid, 'USAGE, CREATE'))
        from pg_catalog.pg_namespace n
        cross join (values ('anon'), ('authenticated'), ('service_role')) r(name)
        where n.nspname = 'sirax_brvm_admin') as schema_exposed,
    (select jsonb_agg(jsonb_build_object('role', rolname, 'login', rolcanlogin, 'bypass_rls', rolbypassrls,
        'inherit', rolinherit, 'auth_usage', has_schema_privilege(oid, 'auth', 'USAGE'),
        'schema_create', has_schema_privilege(oid, 'sirax_brvm_admin', 'CREATE'),
        'private_usage', has_schema_privilege(oid, to_regnamespace('sirax_private'), 'USAGE')) order by rolname)
        from roles) as brvm_roles,
    (select jsonb_agg(jsonb_build_object('table', t.relname, 'owner', pg_get_userbyid(t.relowner),
        'rls', t.relrowsecurity, 'force_rls', t.relforcerowsecurity,
        'edge_has_any_access', has_table_privilege((select oid from roles where rolname = 'sirax_brvm_admin_edge'),
            t.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')) order by t.relname)
        from brvm_tables t) as brvm_tables,
    (select jsonb_agg(jsonb_build_object('function', r.proname, 'owner', r.owner,
        'security_definer', r.prosecdef, 'settings', r.proconfig,
        'public_execute', exists (select from aclexplode(coalesce(r.proacl, acldefault('f', r.proowner))) a
            where a.grantee = 0 and a.privilege_type = 'EXECUTE'),
        'anon_execute', has_function_privilege('anon', r.oid, 'EXECUTE'),
        'authenticated_execute', has_function_privilege('authenticated', r.oid, 'EXECUTE'),
        'service_execute', has_function_privilege('service_role', r.oid, 'EXECUTE'),
        'edge_execute', has_function_privilege((select oid from roles where rolname = 'sirax_brvm_admin_edge'), r.oid, 'EXECUTE'))
        order by r.proname) from routines r) as brvm_functions,
    (select jsonb_agg(jsonb_build_object('table', tablename, 'policy', policyname, 'roles', roles, 'command', cmd)
        order by tablename, policyname) from pg_catalog.pg_policies where schemaname = 'sirax_brvm_admin') as brvm_policies;
