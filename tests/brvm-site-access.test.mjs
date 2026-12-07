import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';

const built = await build({
  bundle: true, platform: 'node', format: 'cjs', write: false,
  stdin: { resolveDir: process.cwd(), contents: `
    export * from './src/admin/brvmAccess';
    export { pages } from './src/design/brvmAdminNavigation';
  ` }
});
const module = { exports: {} };
let response;
let requests = [];
runInNewContext(built.outputFiles[0].text, {
  module, exports: module.exports,
  fetch: async (url, options) => { requests.push([url, options]); return response; }
});
const { brvmRole, brvmCommand, brvmPath, pages } = module.exports;
const origin = 'https://fixture.invalid';
const session = { user: { is_anonymous: false, user_metadata: { role: 'super_admin' } }, access_token: 'fixture-only' };

test('administration navigation has thirteen distinct sections and localized routes', () => {
  assert.equal(pages.length, 13);
  assert.equal(new Set(pages.map(([key]) => key)).size, 13);
  assert.equal(brvmPath('fr'), '/fr/administration-brvm/');
  assert.equal(brvmPath('en'), '/en/administration-brvm/');
  assert.throws(() => brvmRole(session.user), { message: 'access_denied' });
});

test('browser passes the user JWT to the Edge Function and trusts its role response', async () => {
  requests = [];
  response = Response.json({ data: { role: 'super_admin' } });
  assert.equal(brvmRole(await brvmCommand(origin, session, { action: 'access' })), 'super_admin');
  for (const action of ['memberships', 'audit']) {
    response = Response.json({ data: [{ id: 'fixture' }] });
    assert.equal((await brvmCommand(origin, session, { action })).length, 1);
  }
  assert.deepEqual(requests.map(([url, options]) => [url, options.headers.authorization, options.body]), [
    [origin + '/functions/v1/brvm-admin', 'Bearer fixture-only', '{"action":"access"}'],
    [origin + '/functions/v1/brvm-admin', 'Bearer fixture-only', '{"action":"memberships"}'],
    [origin + '/functions/v1/brvm-admin', 'Bearer fixture-only', '{"action":"audit"}']
  ]);
  assert.deepEqual(Object.keys(requests[0][1].headers).sort(), ['authorization', 'content-type']);
});

test('missing sessions, authorization failures and expired sessions never grant access', async () => {
  requests = [];
  await assert.rejects(brvmCommand(origin, null, { action: 'access' }), { message: 'auth_required' });
  assert.equal(requests.length, 0);
  for (const [status, error, expected] of [
    [401, 'Invalid JWT', 'auth_required'], [403, 'mfa_required', 'mfa_required'],
    [403, 'access_denied', 'access_denied'], [403, 'forbidden_origin', 'service_unavailable'],
    [503, 'service_unavailable', 'service_unavailable']
  ]) {
    response = Response.json({ error }, { status });
    await assert.rejects(brvmCommand(origin, session, { action: 'access' }), { message: expected });
  }
  assert.throws(() => brvmRole(null), { message: 'access_denied' });
  assert.throws(() => brvmRole({ role: 'manufactured' }), { message: 'access_denied' });
});
