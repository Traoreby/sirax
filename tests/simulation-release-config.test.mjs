import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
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
  SIRAX_SIMULATION_POOLER_CA_PEM: '-----BEGIN CERTIFICATE-----\nZml4dHVyZQ==\n-----END CERTIFICATE-----',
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

function checkDatabaseConfiguration({ pending = [], failures = {}, successful = true, dnsFailure = false } = {}) {
  const mock = `
    import assert from 'node:assert/strict';
    import child from 'node:child_process';
    import dns from 'node:dns/promises';
    import timers from 'node:timers/promises';
    import { syncBuiltinESMExports } from 'node:module';
    const roles = ['client', 'reader', 'admin', 'worker'];
    const pending = ${JSON.stringify(pending)};
    const failures = ${JSON.stringify(failures)};
    const verified = new Set();
    let read = false, initialized = false, edge = false, delays = 0;
    const expectedUrl = role => {
      const { SUPABASE_PROJECT_REF: project, SIRAX_SIMULATION_POOLER_HOST: host } = process.env;
      const secret = process.env['SIRAX_SIMULATION_' + role.toUpperCase() + '_PG_PASSWORD'];
      return 'postgresql://sirax_sim_hosted_' + role + '.' + project + ':' + secret + '@' + host + ':6543/postgres';
    };
    dns.lookup = async (host, options) => {
      assert.equal(host, 'fixture.pooler.supabase.com');
      assert.deepEqual(options, { all: true });
      if (${dnsFailure}) throw Error(expectedUrl('worker'));
      return [{ address: '192.0.2.1', family: 4 }, { address: '2001:db8::1', family: 6 }];
    };
    child.spawnSync = (command, args, options) => {
      const role = args.at(-1);
      assert.ok(read && roles.includes(role) && !${dnsFailure});
      assert.equal(command, 'deno');
      assert.ok(args.includes('--allow-net=fixture.pooler.supabase.com,192.0.2.1:6543,[2001:db8::1]:6543'));
      assert.ok(args.includes('--cached-only'));
      assert.ok(args.every(arg => !arg.includes('postgresql://')));
      assert.deepEqual(JSON.parse(options.input), {url: expectedUrl(role), ca: process.env.SIRAX_SIMULATION_POOLER_CA_PEM});
      assert.ok(Object.keys(options.env).every(name => !/^(SUPABASE_|SIRAX_|PG)/.test(name)));
      if (pending.includes(role)) assert.ok(initialized);
      const code = failures[role]?.shift();
      if (code === 'DENO_STARTUP') return { status: 1, stdout: '', stderr: options.input };
      if (code === 'NET_PERMISSION') return { status: 1, stdout: '', stderr: 'NotCapable: Requires net access ' + options.input };
      if (code) return { status: 1, stdout: code, stderr: options.input };
      verified.add(role);
      return { status: 0, stdout: 'ok' };
    };
    timers.setTimeout = async ms => { assert.equal(ms, 15000); delays++; };
    syncBuiltinESMExports();
    globalThis.fetch = async (url, options) => {
      const {pathname} = new URL(url);
      assert.equal(options.headers.authorization, 'Bearer fixture-api-token');
      const data = JSON.parse(options.body);
      if (pathname.endsWith('/database/query') && !read) {
        read = true;
        assert.equal(data.read_only, true);
        assert.match(data.query, /pg_catalog.pg_roles/);
        return Response.json(roles.map(role => ({ rolname: 'sirax_sim_hosted_' + role, rolcanlogin: !pending.includes(role) })));
      }
      if (pathname.endsWith('/database/query')) {
        assert.ok(pending.length > 0 && !initialized);
        assert.deepEqual([...verified], roles.filter(role => !pending.includes(role)));
        assert.equal(data.read_only, false);
        assert.match(data.query, /not rolcanlogin/);
        assert.match(data.query, /pg_advisory_xact_lock/);
        assert.deepEqual([...data.query.matchAll(/alter role sirax_sim_hosted_(\\w+) login password 'SCRAM-SHA-256/g)].map(match => match[1]), pending);
        initialized = true;
        return Response.json([]);
      }
      assert.ok(pathname.endsWith('/secrets'));
      assert.equal(verified.size, roles.length);
      assert.equal(initialized, pending.length > 0);
      for (const [index, role] of roles.entries()) assert.deepEqual(data[index], {
        name: 'SIRAX_SIMULATION_' + role.toUpperCase() + '_DATABASE_URL', value: expectedUrl(role)
      });
      edge = true;
      return new Response(null, {status: 204});
    };
    process.on('beforeExit', () => {
      assert.ok(read);
      assert.equal(edge, ${successful});
      if (${successful}) assert.equal(delays, ${pending.flatMap(role => failures[role] ?? []).filter(code => code === '28P01').length});
    });
  `;
  const module = 'data:text/javascript;base64,' + Buffer.from(mock).toString('base64');
  const result = spawnSync(process.execPath, ['--import', module, script, 'configure'], {
    env: fixture, encoding: 'utf8', timeout: 5000
  });
  assert.ifError(result.error);
  for (const value of [fixture.SUPABASE_ACCESS_TOKEN, fixture.SIRAX_SIMULATION_WORKER_PG_PASSWORD, fixture.SIRAX_SIMULATION_CRON_SECRET, 'postgresql://', 'SCRAM-SHA-256']) {
    assert.ok(!(result.stdout + result.stderr).includes(value));
  }
  return result;
}

test('configuration verifies existing logins without rewriting their passwords', () => {
  const result = checkDatabaseConfiguration();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /vérifiée · sirax_sim_hosted_worker/);
});

test('configuration only initializes NOLOGIN roles and retries a transient pooler rejection', () => {
  const result = checkDatabaseConfiguration({pending: ['worker'], failures: {worker: ['28P01', '28P01']}});
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.match(/nouvelle tentative/g)?.length, 2);
});

test('configuration blocks secret updates on persistent or non-authentication errors', () => {
  for (const [pending, failures, retries, code] of [
    [[], ['28P01'], 0, '28P01'],
    [['worker'], ['28P01', '28P01', '28P01'], 2, '28P01'],
    [['worker'], ['42501'], 0, '42501'],
    [['worker'], ['TIMEOUT'], 0, 'TIMEOUT'],
    [[], ['TLS/UNABLE_TO_VERIFY_LEAF_SIGNATURE'], 0, 'TLS/UNABLE_TO_VERIFY_LEAF_SIGNATURE'],
    [[], ['TLS/ERR_TLS_CERT_ALTNAME_INVALID'], 0, 'TLS/ERR_TLS_CERT_ALTNAME_INVALID'],
    [[], ['NET_PERMISSION'], 0, 'NET_PERMISSION'],
    [[], ['DENO_STARTUP'], 0, 'DENO_STARTUP']
  ]) {
    const result = checkDatabaseConfiguration({ pending, failures: {worker: failures}, successful: false });
    assert.equal(result.status, 1, result.stderr);
    assert.ok(result.stderr.includes('sirax_sim_hosted_worker · ' + code));
    assert.equal((result.stdout.match(/nouvelle tentative/g) ?? []).length, retries);
  }
});

test('DNS failure stops delivery before the probe starts or secrets are synchronized', () => {
  const result = checkDatabaseConfiguration({dnsFailure: true, successful: false});
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /Résolution du pooler PostgreSQL · DNS/);
  assert.doesNotMatch(result.stdout, /Connexion PostgreSQL vérifiée/);
});

test('production workflow gates Edge and Vercel delivery on the required checks', () => {
  const workflow = readFileSync(new URL('../.github/workflows/supabase-production.yml', import.meta.url), 'utf8');
  const edge = workflow.slice(workflow.indexOf('\n  functions:'), workflow.indexOf('\n  brvm:'));
  assert.match(edge, /Installer Deno[\s\S]+deno check [^\n]+simulation-probe\.ts[\s\S]+simulation-release\.mjs configure[\s\S]+supabase functions deploy/);
  const release = workflow.slice(workflow.indexOf('\n  simulation-release:'));
  assert.match(release, /needs\.functions\.result == 'success'/);
  assert.match(release, /simulation-release\.mjs verify-backend[\s\S]+vercel deploy[\s\S]+vercel promote/);
});

function checkSite(scenario) {
  const mock = `
    import assert from 'node:assert/strict';
    import {createHash} from 'node:crypto';
    import timers from 'node:timers/promises';
    import {syncBuiltinESMExports} from 'node:module';
    const scenario = ${JSON.stringify(scenario)};
    const origin = new URL(process.env.DEPLOYMENT_URL).origin;
    const deployed = new Map();
    const files = ['/simulation-release.json', ...[
      '/fr/portefeuille/marche-simule/', '/en/portfolio/simulated-market/'
    ].flatMap(prefix => ['', prefix.startsWith('/fr') ? 'societe/' : 'company/', 'admin/'].map(suffix => prefix + suffix + 'index.html'))];
    let reads = 0, publicMarkerReads = 0;
    const waits = [];
    timers.setTimeout = async ms => { waits.push(ms); };
    syncBuiltinESMExports();
    const marker = JSON.stringify({sha: scenario === 'wrong-sha' ? 'old' : process.env.GITHUB_SHA, simulation:true});
    const privatePage = '<meta name="robots" content="noindex,nofollow">';
    const entries = files.map((path, i) => {
      const uid = createHash('sha1').update(path).digest('hex');
      deployed.set(uid, Buffer.from(i ? privatePage : marker).toString('base64'));
      return {name: path.slice(1), uid};
    });
    globalThis.fetch = async (url, options) => {
      const {origin: requestOrigin, pathname, searchParams, hostname} = new URL(url);
      if (requestOrigin === origin) {
        assert.equal(options.redirect, 'manual');
        assert.equal(options.headers?.authorization, undefined);
        if (scenario === 'public-propagating') {
          if (pathname !== files[0]) return new Response(privatePage);
          if (++publicMarkerReads === 1) return new Response(null, {status:404});
          if (publicMarkerReads === 2) return Response.json({sha:'2'.repeat(40),simulation:true});
          return new Response(marker);
        }
        if (['public', 'public-html'].includes(scenario)) return new Response(pathname === files[0] ? scenario === 'public' ? marker : '<html>Login</html>' : privatePage);
        return new Response(null, {status: 302, headers: {location: scenario === 'wrong-redirect' ? 'https://example.com/sso-api' : 'https://vercel.com/sso-api'}});
      }
      assert.equal(requestOrigin, 'https://api.vercel.com');
      assert.equal(options.redirect, 'error');
      assert.equal(options.headers.authorization, 'Bearer fixture-vercel-token');
      assert.equal(searchParams.get('teamId'), 'team_fixture');
      if (pathname.startsWith('/v13/')) return Response.json({id:'dpl_fixture',url:new URL(origin).hostname,project:{id:scenario === 'wrong-project' ? 'prj_other' : 'prj_fixture'},target:'production',readyState:'READY'});
      if (pathname.startsWith('/v6/')) {
        const children = scenario === 'missing-file' ? entries.slice(0, -1) : entries;
        return Response.json([{name:'src',children:[{name:'.vercel',children:[{name:'output',children:[{name:'static',children}]}]}]}]);
      }
      assert.match(pathname, /^\\/v8\\/deployments\\/dpl_fixture\\/files\\//);
      reads++;
      return Response.json({data: deployed.get(pathname.split('/').at(-1))});
    };
    process.on('beforeExit', () => {
      if (!process.exitCode && scenario === 'protected') assert.equal(reads, 7);
      if (!process.exitCode && scenario === 'public-propagating') assert.deepEqual(waits, [3000, 6000]);
    });
  `;
  const module = 'data:text/javascript;base64,' + Buffer.from(mock).toString('base64');
  const result = spawnSync(process.execPath, ['--import', module, script, 'verify-site'], {
    env: {...fixture, GITHUB_SHA: '1'.repeat(40), DEPLOYMENT_URL: scenario.startsWith('public') ? 'https://sirax-psi.vercel.app' : 'https://sirax-fixture.vercel.app'},
    encoding:'utf8', timeout:5000
  });
  assert.ifError(result.error);
  assert.doesNotMatch(result.stdout + result.stderr, /fixture-vercel-token/);
  return result;
}

test('verifies public HTTP and checks the actual deployed files when Vercel SSO protects the candidate', () => {
  for (const scenario of ['public', 'public-propagating', 'protected']) {
    const result = checkSite(scenario);
    assert.equal(result.status, 0, result.stderr);
  }
});

test('Vercel promotion verification rejects unrelated redirects, projects, artifacts and non-JSON public markers', () => {
  for (const [scenario, expected] of [
    ['wrong-redirect', /HTTP 302/], ['wrong-project', /Unexpected Vercel candidate/],
    ['wrong-sha', /Unexpected deployed build identity/], ['missing-file', /Deployed file unavailable/],
    ['public-html', /invalid JSON/]
  ]) {
    const result = checkSite(scenario);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, expected);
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
