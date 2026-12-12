import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/ci/simulation-release.mjs', import.meta.url));
const fixture = {
  SUPABASE_PROJECT_REF: 'ntonjvdvgrmqbzlcrlqy',
  SUPABASE_ACCESS_TOKEN: 'fixture-api-token',
  SUPABASE_DB_PASSWORD: 'fixture-db-password',
  VERCEL_TOKEN: 'fixture-vercel-token',
  VERCEL_ORG_ID: 'team_fixture',
  VERCEL_PROJECT_ID: 'prj_fixture',
  SIRAX_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
  SIRAX_SIMULATION_POOLER_HOST: 'fixture.pooler.supabase.com',
  SIRAX_SIMULATION_CATALOGUE_APPROVED: 'true',
  SIRAX_SIMULATION_CLIENT_PG_PASSWORD: 'a'.repeat(64),
  SIRAX_SIMULATION_READER_PG_PASSWORD: 'b'.repeat(64),
  SIRAX_SIMULATION_ADMIN_PG_PASSWORD: 'c'.repeat(64),
  SIRAX_SIMULATION_WORKER_PG_PASSWORD: 'd'.repeat(64),
  SIRAX_SIMULATION_CRON_SECRET: 'e'.repeat(64)
};

function check(env, mode = 'validate-config') {
  const result = spawnSync(process.execPath, [script, mode], { env, encoding: 'utf8', timeout: 5000 });
  assert.ifError(result.error);
  return result;
}

test('release configuration accepts a complete fixture without connecting to any service', () => {
  const result = check(fixture);
  assert.equal(result.status, 0, result.stderr);
});

test('production preflight reports every missing setting before any network check', () => {
  const result = check({}, 'preflight');
  assert.equal(result.status, 1);
  for (const name of Object.keys(fixture)) assert.ok(result.stderr.includes(name + ' absent'));
});

test('release configuration reports malformed and reused credentials by name only', () => {
  const invalid = 'private-fixture-value';
  const result = check({
    ...fixture,
    SIRAX_SIMULATION_CRON_SECRET: fixture.SIRAX_SIMULATION_WORKER_PG_PASSWORD,
    SIRAX_SIMULATION_CLIENT_PG_PASSWORD: invalid,
    SIRAX_SIMULATION_CATALOGUE_APPROVED: 'false'
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /SIRAX_SIMULATION_CLIENT_PG_PASSWORD incorrectement configuré/);
  assert.match(result.stderr, /SIRAX_SIMULATION_CATALOGUE_APPROVED incorrectement configuré/);
  assert.match(result.stderr, /SIRAX_SIMULATION_CRON_SECRET et SIRAX_SIMULATION_WORKER_PG_PASSWORD doivent être distincts/);
  for (const secret of [invalid, fixture.SIRAX_SIMULATION_WORKER_PG_PASSWORD, fixture.SUPABASE_ACCESS_TOKEN]) {
    assert.ok(!result.stdout.includes(secret) && !result.stderr.includes(secret));
  }
});

function checkBackend({anonymousStatus = 401, quotes = 46} = {}) {
  const mock = `
    import assert from 'node:assert/strict';
    let quotesChecked = false;
    process.on('beforeExit', () => { if (!process.exitCode) assert.ok(quotesChecked); });
    globalThis.fetch = async (url, options) => {
      const {pathname} = new URL(url);
      assert.equal(options.headers.authorization, pathname.endsWith('/database/query') ? 'Bearer fixture-api-token' : undefined);
      if (pathname.endsWith('/database/query')) {
        const {query} = JSON.parse(options.body);
        assert.match(query.trim(), /^select /i);
        assert.doesNotMatch(query, /auth\\.users|portfolios|insert|update|delete/i);
        quotesChecked = true;
        return Response.json([{issuers:48,suspended:'SEMC,SICC',quotes:${quotes},suspended_quotes:0}]);
      }
      if (options.headers['x-sirax-scheduler']) {
        assert.equal(pathname, '/functions/v1/brvm-simulation-tick');
        return Response.json({kind:'simulation',at:'2026-12-11T15:00:00Z',tradable:46});
      }
      assert.match(pathname,/^\\/functions\\/v1\\/(brvm-simulation(?:-tick)?|virtual-wallet)$/);
      return Response.json({error:'auth_required'},{status:${anonymousStatus}});
    };
  `;
  const module = 'data:text/javascript;base64,' + Buffer.from(mock).toString('base64');
  const result = spawnSync(process.execPath, ['--import', module, script, 'verify-backend'], {
    env:fixture, encoding:'utf8', timeout:5000
  });
  assert.ifError(result.error);
  return result;
}

test('production backend checks succeed without opening a user session', () => {
  const result = checkBackend();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /connected user journey is verified manually/);
});

test('production backend checks block publication if anonymous access succeeds or quotes are missing', () => {
  for (const [options,error] of [
    [{anonymousStatus:200}, /did not refuse unauthenticated access/],
    [{quotes:45}, /Unexpected simulated catalogue or latest quotes/]
  ]) {
    const result = checkBackend(options);
    assert.equal(result.status, 1);
    assert.match(result.stderr,error);
  }
});
