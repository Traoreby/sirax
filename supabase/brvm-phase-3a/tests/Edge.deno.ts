import { adminHandler } from '../../functions/brvm-admin/handler.ts';
import type { AdminDependencies } from '../../functions/brvm-admin/handler.ts';
import { brvmEnvironment } from '../../functions/brvm-admin/environment.ts';

const actor = '10000000-0000-0000-0000-000000000001';
const other = '10000000-0000-0000-0000-000000000002';
const sessionId = '20000000-0000-0000-0000-000000000001';
const issuer = 'https://staging.example/auth/v1';
const origin = 'http://127.0.0.1:4181';
const claims = () => ({
    sub: actor, session_id: sessionId, aal: 'aal2', aud: 'authenticated', iss: issuer,
    role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 60
});

function equal(actual: unknown, expected: unknown) {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw Error(`Expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`);
    }
}

function testHandler(overrides: Partial<AdminDependencies> = {}) {
    const calls: unknown[] = [];
    const handler = adminHandler({
        issuer, origins: new Set([origin]), verify: async () => claims(),
        command: async (identity, command) => {
            calls.push({ identity, command });
            return { data: { role: 'editor' } };
        },
        ...overrides
    });
    const send = (body: unknown = { action: 'access' }, token: string | null = 'fixture', from = origin) => handler(
        new Request('http://localhost/brvm-admin', {
            method: 'POST',
            headers: { origin: from, 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
            body: JSON.stringify(body)
        })
    );
    return { send, calls };
}

Deno.test('requires verified, current claims for the staging project', async () => {
    equal((await testHandler().send(undefined, null)).status, 401);
    for (const values of [
        { iss: 'https://other.example/auth/v1' }, { exp: 1 }, { aud: 'anon' }, { role: 'service_role' },
        { session_id: 'invalid' }, { is_anonymous: true }
    ]) {
        const test = testHandler({ verify: async () => ({ ...claims(), ...values }) });
        equal((await test.send()).status, 401);
        equal(test.calls.length, 0);
    }
    equal((await testHandler({ verify: async () => null }).send()).status, 401);
});

Deno.test('AAL1 cannot call the registry even with forged role metadata', async () => {
    const test = testHandler({ verify: async () => ({ ...claims(), aal: 'aal1', user_metadata: { role: 'super_admin' } }) });
    const response = await test.send();
    equal(response.status, 403);
    equal(await response.json(), { error: 'mfa_required' });
    equal(test.calls.length, 0);
});

Deno.test('supplies identity from verified claims, never from the request body', async () => {
    const test = testHandler();
    equal((await test.send({ action: 'access', user_id: other })).status, 400);
    equal((await test.send({ action: 'grant', target: actor, role: 'super_admin', version: 0, reason: 'test' })).status, 403);
    equal((await test.send()).status, 200);
    equal(test.calls, [{ identity: { userId: actor, sessionId }, command: { action: 'access' } }]);
});

Deno.test('reads the registry again after each call and fails closed on database errors', async () => {
    let granted = true;
    const test = testHandler({
        command: async () => granted ? { data: { role: 'editor' } } : { data: null, code: 'PT403' }
    });
    equal((await test.send()).status, 200);
    granted = false;
    equal((await test.send()).status, 403);
    const error = testHandler({ command: async () => { throw new Error('must not be exposed'); } });
    equal(await (await error.send()).json(), { error: 'service_unavailable' });
});

Deno.test('unknown actions and origins cannot reach the administrative service', async () => {
    const test = testHandler();
    for (const action of ['initialize', 'recover', 'publish', 'wallet', 'publications']) {
        equal((await test.send({ action })).status, 400);
    }
    equal((await test.send(undefined, 'fixture', 'https://foreign.example')).status, 403);
    equal(test.calls.length, 0);
    const response = await test.send();
    equal(response.headers.get('access-control-allow-origin'), origin);
    equal(response.headers.get('cache-control'), 'no-store');
});

Deno.test('security events correlate refusals and audit failures without recording request data', async () => {
    const events: unknown[] = [];
    const denied = testHandler({
        verify: async () => ({ ...claims(), aal: 'aal1' }),
        log: event => events.push(event)
    });
    const deniedResponse = await denied.send();
    equal(deniedResponse.status, 403);
    equal(events[0], {
        requestId: deniedResponse.headers.get('x-request-id'), action: 'authorization', code: 'mfa_required'
    });

    const unavailable = testHandler({
        command: async () => ({ data: null, code: 'PT507' }),
        log: event => events.push(event)
    });
    const response = await unavailable.send({
        action: 'grant', target: other, role: 'editor', version: 0, reason: 'sensitive test marker'
    }, 'never-log-the-token');
    equal(response.status, 503);
    equal(await response.json(), { error: 'service_unavailable' });
    equal(events[1], {
        requestId: response.headers.get('x-request-id'), action: 'grant', code: 'audit_write_failed'
    });
    equal(events.length, 2);
});

Deno.test('Production requires the exact project and a dedicated pooler role, and accepts no browser origin', async () => {
    const reference = 'ntonjvdvgrmqbzlcrlqy';
    const pooler = 'aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres';
    const env: Record<string, string> = {
        SUPABASE_URL: `https://${reference}.supabase.co`,
        SIRAX_BRVM_PRODUCTION_REF: reference,
        SIRAX_ADMIN_ORIGINS: origin,
        SIRAX_BRVM_DATABASE_URL: `postgresql://sirax_brvm_admin_edge.${reference}:fixture-only@${pooler}`
    };
    const config = brvmEnvironment(key => env[key]);
    equal(config.origins.size, 0);
    const test = testHandler({ origins: config.origins });
    equal((await test.send()).status, 403);

    for (const invalid of [
        { SIRAX_BRVM_PRODUCTION_REF: 'abcdefghijklmnopqrst' },
        { SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co' },
        { SIRAX_BRVM_DATABASE_URL: `postgresql://postgres.${reference}:fixture-only@${pooler}` },
        { SIRAX_BRVM_DATABASE_URL: env.SIRAX_BRVM_DATABASE_URL + '?sslmode=disable' },
        { SIRAX_BRVM_DATABASE_URL: env.SIRAX_BRVM_DATABASE_URL.replace('pooler.supabase.com', 'foreign.example') }
    ]) {
        const invalidEnv: Record<string, string | undefined> = { ...env, ...invalid };
        try {
            brvmEnvironment(key => invalidEnv[key]);
            throw Error('Bad configuration was accepted');
        } catch (error) {
            equal((error as Error).message, 'BRVM project or database configuration is invalid');
        }
    }
});
