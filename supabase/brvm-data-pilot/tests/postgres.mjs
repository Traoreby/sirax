import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const runtime = process.argv[2] ?? '.preview/brvm-postgres/node_modules/@electric-sql/pglite/dist/index.js';
const { PGlite } = await import(pathToFileURL(resolve(runtime)));
const db = new PGlite();
const id = n => '10000000-0000-0000-0000-00000000000' + n;
const sid = n => id(n).replace(/^1/, '2');
const fid = n => id(n).replace(/^1/, '3');
const roles = ['super_admin', 'editor', 'reviewer', 'brvm_admin'];
const call = async (n, action, payload = {}, aal = 'aal2', session = sid(n)) => {
    await db.query("select set_config('request.jwt.claims', $1, false)",
        [JSON.stringify({ sub: id(n), session_id: session, role: 'authenticated', aal })]);
    await db.exec('set role authenticated');
    try {
        const result = action === 'read'
            ? await db.query('select public.sirax_brvm_pilot_close() as value')
            : await db.query("select public.sirax_brvm_pilot_command($1, 'Test uniquement', $2) as value", [action, payload]);
        return result.rows[0].value;
    } finally {
        await db.exec('reset role');
    }
};
const rejects = (promise, code) => assert.rejects(promise, { code });
const runSQL = async path => db.exec(await readFile(new URL(path, import.meta.url), 'utf8'));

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
    await runSQL('../../migrations/20261207090000_brvm_admin.sql');
    await runSQL('../001_closing_pilot.sql');
    for (let n = 1; n <= 5; n++) {
        await db.query('insert into auth.users(id,email_confirmed_at) values ($1, now())', [id(n)]);
        await db.query("insert into auth.mfa_factors values ($1,$2,'verified','totp')", [fid(n), id(n)]);
        await db.query("insert into auth.sessions (id,user_id,aal,factor_id) values ($1,$2,'aal2',$3)", [sid(n), id(n), fid(n)]);
        if (n <= roles.length) await db.query("insert into sirax_brvm_admin.memberships (user_id,role_code,state,version) values ($1,$2,'active',1)", [id(n), roles[n - 1]]);
    }

    const rights = {
        source_name: 'BRVM — test local', source_url: 'https://www.brvm.org/fr/test-local',
        evidence: 'Fixture synthétique sans valeur contractuelle', valid_from: '2000-01-01T00:00:00Z',
        expires_at: '2099-01-01T00:00:00Z', manual_storage_and_authenticated_display_authorized: true,
        coverage_from: '2000-01-04', coverage_to: '2000-01-10'
    };
    await rejects(call(5, 'queue'), 'PT403');
    await rejects(call(1, 'queue', {}, 'aal1'), 'PT403');
    await rejects(call(1, 'queue', {}, 'aal2', sid(2)), 'PT403');
    await rejects(call(2, 'register_right', rights), 'PT403');
    assert.equal(await call(5, 'read'), null);
    const licence = (await call(1, 'register_right', rights)).id;
    const close = { right_id: licence, session_date: '2000-01-04',
        origin_url: 'https://www.brvm.org/fr/test-local', close_xof: 123, composite_points: 456 };
    await rejects(call(2, 'import', { ...close, session_date: '2000-01-03' }), 'PT403');
    await rejects(call(2, 'import', { ...close, volume: 1.5 }), 'PT400');
    await rejects(call(2, 'import', { ...close, origin_url: 'https://brvm.org.invalid/fr/test' }), 'PT400');
    const first = await call(2, 'import', close);
    assert.deepEqual(await call(2, 'import', { ...close, volume: null }), { id: first.id, unchanged: true });
    assert.equal(await call(5, 'read'), null);
    await rejects(call(2, 'approve', { id: first.id }), 'PT403');
    await rejects(call(4, 'publish', { id: first.id }), 'PT409');
    await call(3, 'approve', { id: first.id });
    const publication = await call(4, 'publish', { id: first.id });
    assert.deepEqual(await call(4, 'publish', { id: first.id }), { id: publication.id, unchanged: true });
    const visible = await call(5, 'read', {}, 'aal1');
    assert.equal(visible.coverage, 'pilot');
    assert.equal(visible.reference.timestamp, undefined);
    assert.equal(visible.equities[0].quote.price, 123);
    assert.equal(visible.indices['BRVM Composite'].level, 456);
    assert.equal(visible.volume, undefined);

    const correction = await call(1, 'import', { ...close, close_xof: 124 });
    assert.ok((await call(3, 'queue')).revisions.every(entry => entry.conflict));
    await rejects(call(1, 'approve', { id: correction.id }), 'PT403');
    await call(3, 'approve', { id: correction.id });
    await rejects(call(1, 'publish', { id: correction.id, expected_publication_id: publication.id }), 'PT403');
    await rejects(call(4, 'publish', { id: correction.id }), 'PT409');
    await db.exec(`
        create function public.reject_pilot_audit() returns trigger language plpgsql as
        $$ begin raise exception 'Synthetic audit failure'; end $$;
        create trigger reject_pilot_audit before insert on sirax_brvm_data.audit_events
        for each row execute function public.reject_pilot_audit();
    `);
    await rejects(call(4, 'publish', { id: correction.id, expected_publication_id: publication.id }), 'P0001');
    assert.equal((await call(5, 'read')).publicationId, publication.id);
    await db.exec('drop trigger reject_pilot_audit on sirax_brvm_data.audit_events');
    const replacement = await call(4, 'publish', { id: correction.id, expected_publication_id: publication.id });
    assert.equal((await call(5, 'read')).equities[0].quote.price, 124);
    await call(4, 'withdraw', { id: correction.id, expected_publication_id: replacement.id });
    assert.equal(await call(5, 'read'), null);
    await call(4, 'publish', { id: correction.id });

    await db.query("update sirax_brvm_data.source_rights set expires_at = now() - interval '1 second' where id = $1", [licence]);
    assert.equal(await call(5, 'read'), null);
    await rejects(call(2, 'import', close), 'PT403');
    await db.query("update sirax_brvm_data.source_rights set expires_at = '2099-01-01' where id = $1", [licence]);
    await call(1, 'revoke_right', { id: licence });
    assert.equal(await call(5, 'read'), null);

    await db.query("update sirax_brvm_admin.memberships set state = 'suspended' where user_id = $1", [id(3)]);
    await rejects(call(3, 'queue'), 'PT403');
    for (const role of ['anon', 'authenticated', 'service_role']) {
        await db.exec('set role ' + role);
        try {
            await rejects(db.query('select * from sirax_brvm_data.close_revisions'), '42501');
            await rejects(db.exec('truncate sirax_brvm_data.audit_events'), '42501');
            if (role !== 'authenticated') await rejects(db.query('select public.sirax_brvm_pilot_close()'), '42501');
        } finally {
            await db.exec('reset role');
        }
    }
    const audit = await db.query('select event from sirax_brvm_data.audit_events');
    assert.equal(audit.rows.filter(row => row.event === 'publish').length, 3);
    assert.equal(audit.rows.filter(row => row.event === 'import').length, 2);
    assert.equal((await call(1, 'queue')).audit.length, audit.rows.length);
    assert.equal((await call(4, 'queue')).audit, null);
    console.log('Pilote BRVM : droits, séparation des rôles, publication, rollback, lecture et audit vérifiés.');
} finally {
    await db.close();
}
