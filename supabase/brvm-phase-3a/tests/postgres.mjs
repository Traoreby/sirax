import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Optional, pinned PostgreSQL WASM runtime installed outside the application dependencies.
const modulePath = process.argv[2] ?? '.preview/brvm-postgres/node_modules/@electric-sql/pglite/dist/index.js';
const { PGlite } = await import(pathToFileURL(resolve(modulePath)));
const db = new PGlite();
const admin = '10000000-0000-0000-0000-000000000001';
const client = '10000000-0000-0000-0000-000000000002';
const other = '10000000-0000-0000-0000-000000000003';
const session = id => id.replace(/^1/, '2');
const factor = id => id.replace(/^1/, '3');
const currentSession = '20000000-0000-0000-0000-000000000009';
const args = (actor, action, target = null, role = null, version = null, reason = null, sessionId = session(actor)) =>
    [actor, sessionId, action, target, role, version, reason];
const adminCall = values =>
    db.query('select sirax_brvm_admin.sirax_brvm_admin_command($1,$2,$3,$4,$5,$6,$7) as result', values)
        .then(value => value.rows[0].result);
const operate = (action, user, sid = null) => db.query(
    'select sirax_brvm_admin.operate_membership($1,$2,$3,$4,$5) as result',
    [action, user, sid, 'TEST-RECOVERY', 'Synthetic staging verification']
).then(value => value.rows[0].result);
const rejects = (promise, code) => assert.rejects(promise, error => error.code === code);
const asRole = async (role, fn) => {
    await db.exec(`set role ${role}`);
    try { return await fn(); }
    finally { await db.exec('reset role'); }
};

try {
    await db.exec(`
        create role anon; create role authenticated; create role service_role bypassrls;
        create schema auth;
        create table auth.users (id uuid primary key, email_confirmed_at timestamptz, banned_until timestamptz,
            deleted_at timestamptz, is_anonymous boolean not null default false);
        create table auth.sessions (id uuid primary key, user_id uuid not null, aal text, not_after timestamptz,
            created_at timestamptz not null default clock_timestamp(), factor_id uuid);
        create table auth.mfa_factors (id uuid primary key, user_id uuid not null, status text, factor_type text);
    `);
    for (const id of [admin, client, other]) {
        await db.query('insert into auth.users(id,email_confirmed_at) values ($1,now())', [id]);
        await db.query("insert into auth.mfa_factors values ($1,$2,'verified','totp')", [factor(id), id]);
        await db.query("insert into auth.sessions (id,user_id,aal,factor_id) values ($1,$2,'aal2',$3)", [session(id), id, factor(id)]);
    }
    for (const file of ['20261203000000_private_requests.sql', '20261203010000_public_request_services.sql', '20261205195024_virtual_wallet.sql']) {
        await db.exec(await readFile(new URL(`../../migrations/${file}`, import.meta.url), 'utf8'));
    }
    const preflight = await readFile(new URL('../preflight-readonly.sql', import.meta.url), 'utf8');
    await db.exec(`
        create role supabase_read_only_user;
        grant usage on schema auth to supabase_read_only_user;
        grant select on all tables in schema auth to supabase_read_only_user;
    `);
    const { query_role: queryRole, migration_role: migrationRole, server_version_num: postgresVersion, ...preflightResult } =
        await asRole('supabase_read_only_user', async () => {
            const ambient = (await db.query(`select has_column_privilege(current_user, 'auth.users', 'id', 'REFERENCES')
                as can_reference_user_id, (select rolcreaterole from pg_roles where rolname = current_user) as can_create_role`)).rows[0];
            assert.deepEqual(ambient, { can_reference_user_id: false, can_create_role: false });
            return (await db.query(preflight)).rows[0];
        });
    assert.equal(queryRole, 'supabase_read_only_user');
    assert.equal(migrationRole, 'postgres');
    assert.ok(postgresVersion >= 160000);
    assert.deepEqual(preflightResult, {
        migration_role_can_login: true, postgres_16_or_newer: true, can_create_role: true,
        can_create_schema: true, can_access_auth: true,
        no_candidate_objects: true, candidate_objects: [], missing_auth_columns_or_privileges: []
    });
    const draft = await readFile(new URL('../../migrations/20261207090000_brvm_admin.sql', import.meta.url), 'utf8');
    await db.exec(draft);
    const metadataPath = new URL('../verify-installed-readonly.sql', import.meta.url);
    const metadata = (await db.query(await readFile(metadataPath, 'utf8'))).rows[0];
    assert.equal(metadata.schema_owner, 'postgres');
    assert.equal(metadata.schema_exposed, false);
    assert.equal(metadata.brvm_roles.length, 2);
    assert.ok(metadata.brvm_roles.every(role => !role.login && !role.bypass_rls && !role.inherit &&
        !role.auth_usage && !role.schema_create && role.private_usage === false));
    assert.equal(metadata.brvm_tables.length, 2);
    assert.ok(metadata.brvm_tables.every(table => table.rls && table.force_rls && !table.edge_has_any_access));
    assert.equal(metadata.brvm_policies.length, 3);
    assert.equal(metadata.brvm_functions.length, 5);
    assert.ok(metadata.brvm_functions.every(fn => !fn.public_execute && !fn.anon_execute
        && !fn.authenticated_execute && !fn.service_execute && fn.settings.includes('search_path=pg_catalog')));
    assert.deepEqual(metadata.brvm_functions.filter(fn => fn.edge_execute).map(fn => fn.function), ['sirax_brvm_admin_command']);
    assert.equal((await db.query('select count(*)::int as count from sirax_brvm_admin.memberships')).rows[0].count, 0);
    const authBoundary = (await db.query(`
        select has_schema_privilege('sirax_brvm_admin_api', 'auth', 'usage') as auth_usage,
            has_column_privilege('sirax_brvm_admin_api', 'auth.sessions', 'id', 'select') as auth_select,
            has_function_privilege('sirax_brvm_admin_api',
                'sirax_brvm_admin.valid_session(uuid,uuid,timestamp with time zone)', 'execute') as helper_execute,
            has_schema_privilege('sirax_brvm_admin_api', 'public', 'create') as public_create
    `)).rows[0];
    assert.deepEqual(authBoundary, { auth_usage: false, auth_select: false, helper_execute: true, public_create: false });
    const helperAcl = (await db.query(`
        select r.name, has_function_privilege(r.name,
            'sirax_brvm_admin.confirmed_user(uuid,boolean)', 'execute') as confirmed,
            has_function_privilege(r.name,
            'sirax_brvm_admin.valid_session(uuid,uuid,timestamp with time zone)', 'execute') as session
        from (values ('anon'), ('authenticated'), ('service_role')) r(name)
    `)).rows;
    assert.equal(helperAcl.length, 3);
    assert.ok(helperAcl.every(row => !row.confirmed && !row.session));
    const collision = (await db.query(preflight)).rows[0];
    assert.equal(collision.no_candidate_objects, false);
    assert.deepEqual(collision.candidate_objects, [
        'role sirax_brvm_admin_api', 'role sirax_brvm_admin_edge', 'schema sirax_brvm_admin'
    ]);
    await asRole('sirax_brvm_admin_api', async () => {
        await rejects(db.query('select id from auth.sessions'), '42501');
        const result = await db.query('select sirax_brvm_admin.valid_session($1,$2) as valid', [admin, session(admin)]);
        assert.equal(result.rows[0].valid, true);
    });
    console.log('✓ Brouillon appliqué sur PostgreSQL éphémère, registre vide');

    for (const role of ['anon', 'authenticated', 'service_role']) {
        await asRole(role, async () => {
            await rejects(adminCall(args(admin, 'access')), '42501');
            await rejects(db.query('select * from sirax_brvm_admin.audit_events'), '42501');
            await rejects(db.query('select sirax_brvm_admin.confirmed_user($1,true)', [admin]), '42501');
            await rejects(db.query('select sirax_brvm_admin.valid_session($1,$2)', [admin, session(admin)]), '42501');
        });
    }
    await asRole('sirax_brvm_admin_edge', async () => {
        await rejects(adminCall(args(client, 'access')), 'PT403');
        await rejects(operate('initialize', admin, session(admin)), '42501');
        await rejects(db.query('select * from sirax_brvm_admin.memberships'), '42501');
        await rejects(db.query('select * from sirax_brvm_admin.audit_events'), '42501');
        await rejects(db.query('select sirax_brvm_admin.valid_session($1,$2)', [admin, session(admin)]), '42501');
        await rejects(db.query('select id from auth.sessions'), '42501');
        await rejects(db.query('select * from sirax_private.virtual_wallets'), '42501');
        await rejects(db.query('select public.sirax_read_transfer($1,$2)', [client, admin]), '42501');
    });
    console.log('✓ Client sans habilitation, rôles navigateur et opérateur depuis l’API refusés');

    await operate('initialize', admin, session(admin));
    await rejects(operate('initialize', other, session(other)), 'PT409');
    await asRole('sirax_brvm_admin_edge', async () => {
        assert.deepEqual(await adminCall(args(admin, 'access')), { role: 'super_admin' });
        await rejects(adminCall(args(admin, 'access', null, null, null, null, session(client))), 'PT403');
        await rejects(adminCall(args(admin, 'grant', admin, 'editor', 1, 'self')), 'PT403');
    });
    await db.query("update auth.sessions set aal = 'aal1' where id = $1", [session(admin)]);
    await asRole('sirax_brvm_admin_edge', () => rejects(adminCall(args(admin, 'access')), 'PT403'));
    await db.query("update auth.sessions set aal = 'aal2' where id = $1", [session(admin)]);
    await db.query("update auth.mfa_factors set status = 'unverified' where id = $1", [factor(admin)]);
    await asRole('sirax_brvm_admin_edge', () => rejects(adminCall(args(admin, 'access')), 'PT403'));
    await db.query("update auth.mfa_factors set status = 'verified' where id = $1", [factor(admin)]);
    const [removedFactor] = (await db.query(
        'delete from auth.mfa_factors where id = $1 returning id, user_id, status, factor_type', [factor(admin)]
    )).rows;
    await asRole('sirax_brvm_admin_edge', () => rejects(adminCall(args(admin, 'access')), 'PT403'));
    await db.query('insert into auth.mfa_factors values ($1,$2,$3,$4)',
        [removedFactor.id, removedFactor.user_id, removedFactor.status, removedFactor.factor_type]);
    await db.query("update auth.sessions set not_after = now() - interval '1 minute' where id = $1", [session(admin)]);
    await asRole('sirax_brvm_admin_edge', () => rejects(adminCall(args(admin, 'access')), 'PT403'));
    await db.query("update auth.sessions set not_after = null where id = $1", [session(admin)]);
    console.log('✓ Initialisation unique, auto-attribution, mauvaise session, AAL1, facteur retiré et session expirée');

    await asRole('sirax_brvm_admin_edge', async () => {
        assert.equal((await adminCall(args(admin, 'grant', client, 'editor', 0, 'test grant'))).version, 1);
        assert.deepEqual(await adminCall(args(client, 'access')), { role: 'editor' });
        await rejects(adminCall(args(client, 'audit')), 'PT403');
        await rejects(adminCall(args(client, 'grant', other, 'super_admin', 0, 'test rejected')), 'PT403');
        await rejects(adminCall(args(admin, 'revoke', client, null, 0, 'stale version')), 'PT409');
        await adminCall(args(admin, 'revoke', client, null, 1, 'test revoke'));
        await rejects(adminCall(args(client, 'access')), 'PT403');
    });
    console.log('✓ Attribution, limites des rôles, conflit de version et révocation au même identifiant de session');

    await db.exec(`
        create function pg_temp.fail_log() returns trigger language plpgsql as
        $$ begin raise sqlstate 'PT503'; end; $$;
        create trigger fail_log before insert on sirax_brvm_admin.audit_events
            for each row execute function pg_temp.fail_log();
    `);
    await asRole('sirax_brvm_admin_edge', () => rejects(adminCall(args(admin, 'grant', other, 'reviewer', 0, 'fail audit')), 'PT507'));
    assert.equal((await db.query('select count(*)::int as count from sirax_brvm_admin.memberships where user_id = $1', [other])).rows[0].count, 0);
    await db.exec('drop trigger fail_log on sirax_brvm_admin.audit_events');
    await asRole('sirax_brvm_admin_api', async () => {
        await rejects(db.query('update sirax_brvm_admin.audit_events set reason = $1', ['tampered']), '42501');
        await rejects(db.query('delete from sirax_brvm_admin.audit_events'), '42501');
        await rejects(db.query('truncate sirax_brvm_admin.audit_events'), '42501');
    });
    console.log('✓ Audit en ajout seul et retour arrière de la mutation lorsque l’écriture d’audit échoue');

    await operate('emergency_suspend', admin);
    await asRole('sirax_brvm_admin_edge', () => rejects(adminCall(args(admin, 'access')), 'PT403'));
    await rejects(operate('recover', admin, session(admin)), 'PT403');
    await db.query("insert into auth.sessions (id,user_id,aal,factor_id) values ($1,$2,'aal2',$3)",
        [currentSession, admin, factor(admin)]);
    await operate('recover', admin, currentSession);
    await asRole('sirax_brvm_admin_edge', async () => {
        await rejects(adminCall(args(admin, 'access')), 'PT403');
        assert.deepEqual(await adminCall(args(admin, 'access', null, null, null, null, currentSession)), { role: 'super_admin' });
        const evidence = await adminCall(args(admin, 'audit', null, null, null, null, currentSession));
        assert.deepEqual(evidence.map(event => event.action), ['recover', 'emergency_suspend', 'revoke', 'grant', 'initialize']);
    });
    console.log('✓ Suspension, nouvelle session AAL2 exigée, ancienne session refusée et cinq événements vérifiés');
    const currentAdmin = (action, target, role, version, reason) =>
        args(admin, action, target, role, version, reason, currentSession);
    await asRole('sirax_brvm_admin_edge', async () => {
        await adminCall(currentAdmin('grant', other, 'reviewer', 0, 'test reviewer'));
        await adminCall(currentAdmin('suspend', other, null, 1, 'test suspension'));
        await rejects(adminCall(currentAdmin('revoke', other, null, 2, 'cannot clear suspension')), 'PT409');
        await rejects(adminCall(currentAdmin('grant', other, 'super_admin', 2, 'cannot regrant suspended access')), 'PT409');
    });
    await db.query("update auth.mfa_factors set status = 'unverified' where id = $1", [factor(client)]);
    await asRole('sirax_brvm_admin_edge', () =>
        rejects(adminCall(currentAdmin('grant', client, 'super_admin', 2, 'factor required')), 'PT400'));
    await db.query("update auth.mfa_factors set status = 'verified' where id = $1", [factor(client)]);
    await asRole('sirax_brvm_admin_edge', async () => {
        await adminCall(currentAdmin('grant', client, 'super_admin', 2, 'second eligible administrator'));
        await adminCall(currentAdmin('revoke', client, null, 3, 'eligible administrator retained'));
        await rejects(adminCall(currentAdmin('revoke', admin, null, 3, 'last administrator')), 'PT403');
    });
    assert.equal((await db.query('select state from sirax_brvm_admin.memberships where user_id = $1', [other])).rows[0].state, 'suspended');
    console.log('✓ Suspension préservée, TOTP exigé pour le super administrateur et maintien d’un accès utilisable');
    await asRole('sirax_brvm_admin_api', async () => {
        await rejects(db.query('select * from sirax_private.virtual_wallets'), '42501');
        await rejects(db.query('select * from sirax_private.contact_requests'), '42501');
        await rejects(db.query('select public.sirax_wallet_read($1, null)', [client]), '42501');
    });
    for (const role of ['sirax_wallet_api', 'sirax_public_api']) {
        await asRole(role, async () => {
            await rejects(db.query('select * from sirax_brvm_admin.memberships'), '42501');
            await rejects(adminCall(args(admin, 'access')), '42501');
        });
    }
    const auditCount = async () => (await db.query(
        'select count(*)::int as count from sirax_brvm_admin.audit_events')).rows[0].count;
    const beforeRollback = await auditCount();
    const rollback = await readFile(new URL('../disable-access.sql', import.meta.url), 'utf8');
    // Give the throwaway role the same login attribute it would have after provisioning, with no usable password.
    await db.exec('alter role sirax_brvm_admin_edge login');
    await db.exec(rollback);
    assert.equal((await db.query("select rolcanlogin from pg_roles where rolname = 'sirax_brvm_admin_edge'")).rows[0].rolcanlogin, false);
    await asRole('sirax_brvm_admin_edge', () => rejects(
        adminCall(args(admin, 'access', null, null, null, null, currentSession)), '42501'));
    assert.equal(await auditCount(), beforeRollback);
    console.log('✓ Retour arrière BRVM confirmé sans retrait de données ni modification des fonctions historiques');
    const wallet = await readFile(new URL('../../checks/virtual-wallet-integration.sql', import.meta.url), 'utf8');
    await db.exec(wallet);
    const requests = await readFile(new URL('../../checks/public-services-integration.sql', import.meta.url), 'utf8');
    await db.exec(requests);
    console.log('✓ Isolation des rôles SQL et scénarios transactionnels portefeuille et demandes publiques existants');
} finally {
    await db.close();
}
