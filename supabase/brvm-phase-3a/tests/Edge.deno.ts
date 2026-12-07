import { adminHandler } from '../../functions/brvm-admin/handler.ts';
import type { AdminDependencies } from '../../functions/brvm-admin/handler.ts';
import { brvmEnvironment } from '../../functions/brvm-admin/environment.ts';

const actor = '10000000-0000-0000-0000-000000000001';
const other = '10000000-0000-0000-0000-000000000002';
const sessionId = '20000000-0000-0000-0000-000000000001';
const issuer = 'https://staging.example/auth/v1';
const origin = 'http://127.0.0.1:4181';
const productionOrigin = 'https://sirax-psi.vercel.app';
const reference = 'ntonjvdvgrmqbzlcrlqy';
const pooler = 'aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres';
const productionEnv: Record<string, string> = {
    SUPABASE_URL: `https://${reference}.supabase.co`,
    SIRAX_BRVM_PRODUCTION_REF: reference,
    SIRAX_ADMIN_ORIGINS: `${origin},*,https://evil-vercel.app`,
    SIRAX_BRVM_DATABASE_URL: `postgresql://sirax_brvm_admin_edge.${reference}:fixture-only@${pooler}`
};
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
    return { send, calls, handler };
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

Deno.test('Production requires the exact project and a dedicated pooler role', () => {
    const env = productionEnv;
    equal([...brvmEnvironment(key => env[key]).origins], [productionOrigin]);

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

Deno.test('Production preflight allows only the exact SIRAX origin and advertises minimal CORS', async () => {
    const { origins } = brvmEnvironment(key => productionEnv[key]);
    const { handler, calls } = testHandler({
        origins,
        verify: async () => { throw Error('Preflight must not request authentication'); }
    });
    const preflight = (from: string) => handler(new Request('http://localhost/brvm-admin', {
        method: 'OPTIONS', headers: {
            origin: from, 'access-control-request-method': 'POST',
            'access-control-request-headers': 'authorization,content-type'
        }
    }));
    const approved = await preflight(productionOrigin);
    equal(approved.status, 204);
    equal(await approved.text(), '');
    equal(approved.headers.get('access-control-allow-origin'), productionOrigin);
    equal(approved.headers.get('access-control-allow-methods'), 'POST, OPTIONS');
    equal(approved.headers.get('access-control-allow-headers'), 'authorization, content-type');
    equal(approved.headers.get('access-control-expose-headers'), 'x-request-id');
    equal(approved.headers.get('access-control-allow-credentials'), null);
    equal(approved.headers.get('vary'), 'Origin');

    for (const from of [
        origin, 'https://foreign.example', 'https://evil-vercel.app', 'https://preview.sirax-psi.vercel.app',
        'https://sirax-psi.vercel.app.foreign.example', 'http://sirax-psi.vercel.app',
        'https://sirax-psi.vercel.app:444', 'null'
    ]) {
        const rejected = await preflight(from);
        equal(rejected.status, 403);
        equal(await rejected.json(), { error: 'forbidden_origin' });
        equal(rejected.headers.get('access-control-allow-origin'), null);
        equal(rejected.headers.get('vary'), 'Origin');
    }
    equal(calls.length, 0);
});

Deno.test('Production browser requests retain JWT, AAL2 and membership enforcement', async () => {
    const config = brvmEnvironment(key => productionEnv[key]);
    const prodIssuer = config.projectUrl + '/auth/v1';
    let member = false;
    const received: unknown[] = [];
    const { send } = testHandler({
        issuer: prodIssuer,
        origins: config.origins,
        verify: async token => token === 'invalid' ? null :
            { ...claims(), iss: prodIssuer, aal: token === 'aal1' ? 'aal1' : 'aal2' },
        command: async (identity, command) => {
            received.push({ identity, command });
            return member ? { data: { role: 'super_admin' } } : { data: null, code: 'PT403' };
        }
    });
    for (const [token, status, error] of [
        [null, 401, 'auth_required'], ['invalid', 401, 'auth_required'], ['aal1', 403, 'mfa_required']
    ] as const) {
        const result = await send(undefined, token, productionOrigin);
        equal(result.status, status);
        equal(await result.json(), { error });
        equal(result.headers.get('access-control-allow-origin'), productionOrigin);
        equal(result.headers.get('vary'), 'Origin');
    }
    equal(received.length, 0);
    const denied = await send(undefined, 'aal2', productionOrigin);
    equal(denied.status, 403);
    equal(await denied.json(), { error: 'access_denied' });
    equal(received.length, 1);
    member = true;
    const allowed = await send(undefined, 'aal2', productionOrigin);
    equal(allowed.status, 200);
    equal(await allowed.json(), { data: { role: 'super_admin' } });
    equal(allowed.headers.get('access-control-allow-origin'), productionOrigin);
    equal(allowed.headers.get('vary'), 'Origin');
    const foreign = await send(undefined, 'aal2', 'https://evil-vercel.app');
    equal(foreign.status, 403);
    equal(await foreign.json(), { error: 'forbidden_origin' });
    equal(foreign.headers.get('access-control-allow-origin'), null);
    equal(received, Array.from({ length: 2 }, () => ({
        identity: { userId: actor, sessionId }, command: { action: 'access' }
    })));
});
