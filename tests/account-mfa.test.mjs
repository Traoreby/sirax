import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const origin = 'https://auth-fixture.invalid';
const { outputFiles: [bundle] } = await build({
  absWorkingDir: root,
  entryPoints: ['src/web/supabaseServices.ts'],
  bundle: true, format: 'cjs', platform: 'node', packages: 'external', write: false,
  define: { __SIRAX_SUPABASE_OVERRIDE__: JSON.stringify({ url: origin, siteOrigin: origin, key: 'fixture' }) }
});
const selected = '66666666-0000-4000-8000-000000000001';
const second = '66666666-0000-4000-8000-000000000002';
const foreign = '66666666-0000-4000-8000-000000000003';
const totp = (id, status = 'verified') => ({ id, factor_type: 'totp', status, friendly_name: id.slice(-1) });
const seedUser = { id: '77777777-0000-4000-8000-000000000001', email: 'mfa@example.test', aud: 'authenticated' };
const encode = object => Buffer.from(JSON.stringify(object)).toString('base64url');
const authError = (code, status = 400) => Response.json({ code, message: code }, {
  status, headers: { 'x-supabase-api-version': '2024-01-01' }
});

async function fixture(initial, initialLevel = 'aal1') {
  let validToken;
  let serial = 0;
  let factors = [...initial];
  const fixtureState = { expired: false, refuseRemoval: false, refuseRefresh: false, keepFactor: false };
  const calls = [];
  const user = () => ({ ...seedUser, factors });
  const issue = level => {
    validToken = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({
      sub: seedUser.id, aal: level, exp: Math.floor(Date.now() / 1000) + 3600, iat: ++serial
    }) + '.Zml4dHVyZQ';
    return Response.json({ access_token: validToken, expires_in: 3600, refresh_token: 'fixture', user: user() });
  };
  const fakeFetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, origin);
    const method = init?.method ?? 'GET';
    const path = url.pathname;
    calls.push(method + ' ' + path);
    if (path === '/auth/v1/token') {
      if (url.searchParams.get('grant_type') === 'password') return issue(initialLevel);
      if (fixtureState.refuseRefresh) return authError('refresh_token_not_found');
      return issue(factors.some(factor => factor.status === 'verified') ? 'aal2' : 'aal1');
    }
    const bearer = new Headers(init?.headers).get('authorization');
    if (fixtureState.expired || bearer !== 'Bearer ' + validToken) return authError('session_not_found', 401);
    if (path === '/auth/v1/user') return Response.json(user());
    const match = path.match(/^\/auth\/v1\/factors\/([^/]+)(?:\/(challenge|verify))?$/);
    if (!match) throw new Error('Unexpected Auth endpoint ' + path);
    const [, id, action] = match;
    if (!factors.some(factor => factor.id === id)) return authError('mfa_factor_not_found', 404);
    if (action === 'challenge') return Response.json({ id: 'fixture-challenge', expires_at: 9999999999 });
    if (action === 'verify') {
      const { code } = JSON.parse(init.body);
      if (code === '111111') return authError('mfa_verification_failed');
      if (code === '222222') return authError('mfa_challenge_expired');
      if (code === '333333') return authError('mfa_verification_rejected');
      return issue('aal2');
    }
    assert.equal(method, 'DELETE');
    assert.equal(JSON.parse(Buffer.from(validToken.split('.')[1], 'base64url')).aal, 'aal2');
    if (fixtureState.refuseRemoval) return authError('unexpected_failure', 503);
    if (!fixtureState.keepFactor) factors = factors.filter(factor => factor.id !== id);
    return Response.json({ id });
  };
  const module = { exports: {} };
  runInNewContext(bundle.text, {
    module, exports: module.exports, require: createRequire(import.meta.url),
    window: { location: { hash: '' } }, Request, URL, URLSearchParams, fetch: fakeFetch
  });
  const { account } = module.exports.createSupabaseServices({});
  await account.signInWithPassword(seedUser.email, 'fixture-password');
  return { account, security: account.security, calls, fixtureState };
}

test('only a verified TOTP factor listed for this account can be removed', async () => {
  const { account, security, calls } = await fixture([totp(selected, 'unverified')]);
  assert.equal(await account.signedIn(), true);
  assert.equal((await security.factors()).totp.length, 0);
  for (const id of [selected, foreign]) {
    await assert.rejects(security.remove(id), { code: 'mfa_factor_unavailable' });
  }
  assert.equal(calls.some(call => call.startsWith('DELETE')), false);
});

test('AAL1 requires the chosen TOTP factor and refuses wrong, expired and rejected codes', async () => {
  const { account, security, calls } = await fixture([totp(selected)]);
  assert.equal(await account.signedIn(), false);
  assert.equal((await security.remove(selected)).status, 'verification_required');
  for (const [code, reason] of [['111111', 'mfa_verification_failed'],
    ['222222', 'mfa_challenge_expired'], ['333333', 'mfa_verification_rejected']]) {
    await assert.rejects(security.remove(selected, code), { code: reason });
  }
  assert.equal(calls.some(call => call.startsWith('DELETE')), false);
  const result = await security.remove(selected, '123456');
  assert.equal(result.status, 'removed');
  assert.equal(result.factors.totp.length, 0);
  assert.equal(await account.signedIn(), true);
});

test('AAL2 deletes only the selected factor, refreshes the session and rereads the registry', async () => {
  const otherFactor = { id: foreign, factor_type: 'phone', status: 'verified' };
  const { security, calls } = await fixture([totp(selected), totp(second), otherFactor], 'aal2');
  const result = await security.remove(second);
  assert.equal(result.status, 'removed');
  assert.equal(result.factors.otherVerified, true);
  assert.equal(result.factors.totp.length, 1);
  assert.equal(result.factors.totp[0].id, selected);
  const mutation = calls.indexOf('DELETE /auth/v1/factors/' + second);
  assert.deepEqual(calls.slice(mutation), ['DELETE /auth/v1/factors/' + second, 'POST /auth/v1/token', 'GET /auth/v1/user']);
  assert.equal(calls.some(call => call.endsWith('/challenge')), false);
  assert.equal((await security.factors()).totp[0].id, selected);
});

test('no success when Auth refuses the deletion, cannot refresh or still lists the factor', async () => {
  for (const [flag, reason] of [['refuseRemoval', { status: 503 }], ['refuseRefresh', { code: 'refresh_token_not_found' }],
    ['keepFactor', { code: 'mfa_removal_unconfirmed' }]]) {
    const { security, fixtureState } = await fixture([totp(selected)], 'aal2');
    fixtureState[flag] = true;
    await assert.rejects(security.remove(selected), reason);
    if (flag !== 'refuseRefresh') assert.equal((await security.factors()).totp.length, 1);
  }
});

test('an expired session cannot send a deletion request', async () => {
  const { security, calls, fixtureState } = await fixture([totp(selected)], 'aal2');
  fixtureState.expired = true;
  await assert.rejects(security.remove(selected), { status: 400 });
  assert.equal(calls.some(call => call.startsWith('DELETE')), false);
});
