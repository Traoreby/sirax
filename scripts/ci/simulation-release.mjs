import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { probeNetworkPermission } from './simulation-probe-network.mjs';
const target = 'ntonjvdvgrmqbzlcrlqy';
const api = 'https://api.supabase.com/v1/projects/' + target;
const apiOrigin = 'https://' + target + '.supabase.co';
const site = 'https://sirax-psi.vercel.app';
const required = name => {
  const value = process.env[name];
  if (!value) throw Error('Missing ' + name);
  return value;
};
const secret = name => {
  const value = required(name);
  if (!/^[a-f0-9]{64}$/.test(value)) throw Error(name + ' must be 64 lowercase hex characters.');
  return value;
};
function scram(password) {
  const salt = randomBytes(16);
  const salted = pbkdf2Sync(password, salt, 4096, 32, 'sha256');
  const key = label => createHmac('sha256', salted).update(label).digest();
  const stored = createHash('sha256').update(key('Client Key')).digest('base64');
  return 'SCRAM-SHA-256$4096:'+salt.toString('base64')+'$'+stored+':'+key('Server Key').toString('base64');
}

const roles = ['client','reader','admin','worker'];
const login = role => 'sirax_sim_hosted_' + role;
const probeScript = fileURLToPath(new URL('./simulation-probe.ts', import.meta.url));
const probeEnvironment = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  /^(PATH|HOME|USERPROFILE|LOCALAPPDATA|SYSTEMROOT|TEMP|TMP|DENO_DIR)$/i.test(name)));
const simulationPasswords = roles.map(role => 'SIRAX_SIMULATION_' + role.toUpperCase() + '_PG_PASSWORD');
const cronSecret = 'SIRAX_SIMULATION_CRON_SECRET';
const poolerCa = 'SIRAX_SIMULATION_POOLER_CA_PEM';
const caPattern = /^-----BEGIN CERTIFICATE-----\r?\n(?:[A-Za-z0-9+/=]+\r?\n)+-----END CERTIFICATE-----\s*$/;
const mode = process.argv[2];

function validateReleaseConfig() {
  const rules = {
    SUPABASE_PROJECT_REF: value => value === target,
    SUPABASE_ACCESS_TOKEN: null,
    SUPABASE_DB_PASSWORD: null,
    VERCEL_TOKEN: null,
    VERCEL_ORG_ID: /^team_[a-zA-Z0-9]+$/,
    VERCEL_PROJECT_ID: /^prj_[a-zA-Z0-9]+$/,
    SIRAX_SUPABASE_PUBLISHABLE_KEY: /^sb_publishable_[-a-zA-Z0-9_]+$/,
    SIRAX_SIMULATION_POOLER_HOST: /^[a-z0-9-]+\.pooler\.supabase\.com$/,
    [poolerCa]: caPattern,
    SIRAX_SIMULATION_CATALOGUE_APPROVED: value => value === 'true'
  };
  const distinct = [...simulationPasswords, cronSecret];
  for (const name of distinct) rules[name] = /^[a-f0-9]{64}$/;

  const issues = [];
  const seen = new Map();
  for (const [name, rule] of Object.entries(rules)) {
    const value = process.env[name];
    if (!value?.trim()) issues.push(name + ' absent');
    else if (rule && !(typeof rule === 'function' ? rule(value) : rule.test(value))) {
      issues.push(name + ' incorrectement configuré');
    } else if (distinct.includes(name)) {
      if (seen.has(value)) issues.push(name + ' et ' + seen.get(value) + ' doivent être distincts');
      else seen.set(value, name);
    }
  }
  if (issues.length) throw new Error('Configuration de livraison invalide\n' + issues.join('\n'));
}

async function request(url, options, label) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw Error(label + ' HTTP ' + response.status);
  const body = await response.text();
  if (!body) return null;
  try { return JSON.parse(body); }
  catch { throw Error(label + ' returned invalid JSON.'); }
}

function manage(path, data, label) {
  return request(api + path, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + required('SUPABASE_ACCESS_TOKEN'), 'content-type': 'application/json' },
    body: JSON.stringify(data)
  }, label);
}

function credentials() {
  if (required('SUPABASE_PROJECT_REF') !== target) throw Error('Incorrect project.');
  if (required('SIRAX_SIMULATION_CATALOGUE_APPROVED') !== 'true') {
    throw Error('The owner must confirm the pedagogical catalogue may be used before release.');
  }
  const host = required('SIRAX_SIMULATION_POOLER_HOST');
  if (!/^[a-z0-9-]+\.pooler\.supabase\.com$/.test(host)) throw Error('Invalid project pooler hostname.');
  const passwords = Object.fromEntries(roles.map(role =>
    [role, secret('SIRAX_SIMULATION_' + role.toUpperCase() + '_PG_PASSWORD')]));
  const cron = secret('SIRAX_SIMULATION_CRON_SECRET');
  if (new Set([...Object.values(passwords),cron]).size !== roles.length + 1) throw Error('Each simulation credential must be distinct.');
  return {host, passwords, cron};
}

const query = (sql, read_only, label) => manage('/database/query', {query: sql, read_only}, label);
const vaultHash = value => createHash('sha256').update(value).digest('hex');

function vercelFiles(entries, prefix = '') {
  return entries.flatMap(({ name, path, uid, children }) => {
    const file = path ?? prefix + name;
    return children ? vercelFiles(children, file + '/') : [[file, uid]];
  });
}

async function protectedVercelFiles(hostname) {
  const token = required('VERCEL_TOKEN');
  const teamId = required('VERCEL_ORG_ID');
  const projectId = required('VERCEL_PROJECT_ID');
  const read = (path, label) => {
    const url = new URL(path, 'https://api.vercel.com');
    url.searchParams.set('teamId', teamId);
    return request(url.href, { headers: { authorization: 'Bearer ' + token }, redirect: 'error' }, label);
  };
  const deployment = await read('/v13/deployments/' + encodeURIComponent(hostname), 'Read Vercel deployment');
  if (!/^dpl_[a-zA-Z0-9]+$/.test(deployment?.id ?? '') || deployment.url !== hostname ||
      (deployment.projectId ?? deployment.project?.id) !== projectId || deployment.readyState !== 'READY' || deployment.target !== 'production') {
    throw Error('Unexpected Vercel candidate deployment.');
  }
  const tree = await read(`/v6/deployments/${deployment.id}/files`, 'List deployed files');
  const files = new Map(vercelFiles(Array.isArray(tree) ? tree : tree.files));
  return async path => {
    const staticPath = '.vercel/output/static' + path;
    const uid = files.get('src/' + staticPath) ?? files.get(staticPath);
    if (!/^[a-f0-9]{40}$/.test(uid ?? '')) throw Error('Deployed file unavailable: ' + path);
    const file = await read(`/v8/deployments/${deployment.id}/files/${uid}`, 'Read deployed file ' + path);
    const content = typeof file === 'string' ? file : file?.data;
    if (typeof content !== 'string') throw Error('Unexpected deployed file response: ' + path);
    return Buffer.from(content, 'base64').toString('utf8');
  };
}

async function verifyPooler(role, network, url, ca, initialized) {
  const attempts = initialized ? 3 : 1;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const result = spawnSync('deno', [
      'run', '--node-modules-dir=none', '--frozen', '--cached-only', '--no-prompt', '--allow-env', network, probeScript, role
    ], { input: JSON.stringify({url, ca}), env: probeEnvironment, encoding: 'utf8', timeout: 35_000 });
    const output = result.stdout?.trim();
    if (result.status === 0 && output === 'ok') {
      console.log('Connexion PostgreSQL vérifiée · ' + login(role));
      return;
    }
    let code = 'DENO_STARTUP';
    if (result.error?.code === 'ETIMEDOUT') code = 'TIMEOUT';
    else if (result.status === 1 && /^(?:[0-9A-Z]{5}|TIMEOUT|DNS|NET_PERMISSION|NETWORK|TLS\/[A-Z0-9_]{1,80}|PROBE_INTERNAL)$/.test(output ?? '')) code = output;
    else if (/NotCapable: Requires net access/.test(result.stderr ?? '')) code = 'NET_PERMISSION';
    if (code === '28P01' && attempt < attempts) {
      console.log(`Connexion PostgreSQL · ${login(role)} · ${code} · nouvelle tentative dans 15 s`);
      await delay(15_000);
      continue;
    }
    throw Error(`Connexion PostgreSQL refusée · ${login(role)} · ${code}. Livraison bloquée.`);
  }
}

if (mode === 'validate-config') {
  validateReleaseConfig();
}
else if (mode === 'preflight') {
  validateReleaseConfig();
  const {cron} = credentials();
  const [row] = await query(`
    select exists (select from pg_available_extensions where name='pg_cron')
      and exists (select from pg_available_extensions where name='pg_net')
      and exists (select from pg_extension where extname='supabase_vault') as available,
      (select count(*)::int from supabase_migrations.schema_migrations where version in
        ('20261203000000','20261203010000','20261205195024','20261207090000')) as foundations
  `, true, 'Production prerequisites');
  if (!row?.available || row.foundations !== 4) throw Error('Missing Supabase extensions or SIRAX foundation.');
  const [vault] = await query(`
    select count(*)=1 as matches from vault.decrypted_secrets
      where name='sirax_simulation_cron'
        and encode(sha256(convert_to(decrypted_secret,'UTF8')),'hex')='${vaultHash(cron)}'
  `, false, 'Verify existing Vault scheduler credential');
  if (!vault?.matches) throw Error('Vault must hold the same scheduler credential as GitHub production.');
}
else if (mode === 'verify-schema') {
  if (required('SUPABASE_PROJECT_REF') !== target) throw Error('Incorrect project.');
  const [state] = await query(`
    select (select count(*)::int from supabase_migrations.schema_migrations where version in (
      '20261211160453','20261211160454','20261211160456','20261211160458','20261211160459',
      '20261211160501','20261211160503','20261211160504','20261211160506','20261222191000')) as applied,
      not exists (select from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where n.nspname='sirax_brvm_simulation' and c.relkind='r'
        and (not c.relrowsecurity or not c.relforcerowsecurity)) as isolated,
      not exists (select from unnest(array['anon','authenticated','service_role']) a(role_name)
        cross join pg_namespace n left join pg_proc p on p.pronamespace=n.oid
        where n.nspname='sirax_brvm_simulation'
        and (has_schema_privilege(a.role_name,n.oid,'USAGE')
          or has_function_privilege(a.role_name,p.oid,'EXECUTE'))) as private
  `, true, 'Verify simulation migrations and grants');
  if (!state?.isolated || !state.private || state.applied !== 10) throw Error('Unexpected applied versions, RLS or privileges.');
}
else if (mode === 'configure') {
  const {host,passwords,cron} = credentials();
  const ca = required(poolerCa);
  if (!caPattern.test(ca)) throw Error(poolerCa + ' must contain the Supabase PostgreSQL CA in PEM format.');
  const logins = roles.map(role => `'${login(role)}'`).join(', ');
  const current = await query(`select rolname, rolcanlogin from pg_catalog.pg_roles where rolname in (${logins})`,
    true, 'Read simulation database logins');
  const loginState = new Map(current.map(row => [row.rolname, row.rolcanlogin]));
  if (roles.some(role => typeof loginState.get(login(role)) !== 'boolean')) {
    throw Error('Simulation database roles are missing or their LOGIN status is unavailable.');
  }
  let network;
  try { network = await probeNetworkPermission(host, 6543); }
  catch { throw Error('Résolution du pooler PostgreSQL · DNS · Livraison bloquée.'); }
  const urls = Object.fromEntries(roles.map(role =>
    [role, `postgresql://${login(role)}.${target}:${passwords[role]}@${host}:6543/postgres`]));
  const pending = roles.filter(role => !loginState.get(login(role)));
  for (const role of roles.filter(role => loginState.get(login(role)))) {
    await verifyPooler(role, network, urls[role], ca, false);
  }
  if (pending.length) {
    // Recheck LOGIN under the release lock. A concurrent configuration may have initialized it already.
    const initialize = pending.map(role => `
      if exists (select from pg_catalog.pg_roles where rolname = '${login(role)}' and not rolcanlogin) then
        alter role ${login(role)} login password '${scram(passwords[role])}';
      end if;`).join('\n');
    await query(`begin;
      select pg_catalog.pg_advisory_xact_lock(4984854, 5);
      do $simulation_logins$ begin ${initialize} end; $simulation_logins$;
      commit;`, false, 'Initialize simulation database logins');
    for (const role of pending) await verifyPooler(role, network, urls[role], ca, true);
  }
  const secrets = roles.map(role => ({
    name: 'SIRAX_SIMULATION_' + role.toUpperCase() + '_DATABASE_URL',
    value: urls[role]
  }));
  secrets.push({name: 'SIRAX_SIMULATION_CRON_SECRET', value: cron});
  await manage('/secrets', secrets, 'Configure simulation Edge secrets');
}
else if (mode === 'schedule') {
  const cron = secret('SIRAX_SIMULATION_CRON_SECRET');
  if (required('SUPABASE_PROJECT_REF') !== target) throw Error('Incorrect project.');
  await query(`
    begin;
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    do $setup$
    begin
      if not exists (select from vault.decrypted_secrets where name='sirax_simulation_cron'
        and encode(sha256(convert_to(decrypted_secret,'UTF8')),'hex')='${vaultHash(cron)}') then
        raise exception 'Vault scheduler credential mismatch';
      end if;
    end;
    $setup$;
    select cron.schedule('sirax-simulation-tick','* 9-15 * * 1-5',$job$
      select net.http_post(
        url := '${apiOrigin}/functions/v1/brvm-simulation-tick',
        headers := jsonb_build_object('content-type','application/json','x-sirax-scheduler',
          (select decrypted_secret from vault.decrypted_secrets where name='sirax_simulation_cron')),
        body := '{}'::jsonb,
        timeout_milliseconds := 55000
      );
    $job$);
    do $verify$
    begin
      if current_setting('cron.timezone',true) is distinct from 'GMT'
        and current_setting('cron.timezone',true) is distinct from 'UTC'
        and current_setting('cron.timezone',true) is distinct from 'Etc/UTC' then
        raise exception 'Supabase Cron must use UTC for SIRAX';
      end if;
      if (select count(*) from cron.job where active and jobname='sirax-simulation-tick' and schedule='* 9-15 * * 1-5') <> 1 then
        raise exception 'Expected one enabled simulation job';
      end if;
    end;
    $verify$;
    commit;
  `, false, 'Install simulation schedule');
}
else if (mode === 'verify-backend') {
  if (required('SUPABASE_PROJECT_REF') !== target) throw Error('Incorrect project.');
  const cron = secret('SIRAX_SIMULATION_CRON_SECRET');
  const key = required('SIRAX_SUPABASE_PUBLISHABLE_KEY');
  const edge = apiOrigin + '/functions/v1/brvm-simulation';
  const post = (headers, value) => ({
    method:'POST', headers: {'content-type':'application/json', ...headers}, body: JSON.stringify(value)
  });
  const headers = { apikey:key, origin:site };
  const probes = [
    ['Market', edge, headers, {resource:'market',write:false,payload:{}} ],
    ['Simulation administration', edge, headers, {resource:'admin',write:false,payload:{}} ],
    ['Scheduler', edge + '-tick', {apikey:key}, {}],
    ['Existing wallet', apiOrigin + '/functions/v1/virtual-wallet', headers, {action:'read'}]
  ];
  for (const [label,url,probeHeaders,payload] of probes) {
    const rejected = await fetch(url, {...post(probeHeaders,payload),signal:AbortSignal.timeout(12000)});
    if (rejected.status !== 401) throw Error(label + ' did not refuse unauthenticated access.');
    if (label !== 'Existing wallet' && (await rejected.json()).error !== 'auth_required') {
      throw Error(label + ' did not return the expected authorization response.');
    }
  }
  for (let step=0; step<7; step++) {
    const state = await request(edge + '-tick',post({'x-sirax-scheduler':cron},{}),'Run authenticated scheduler');
    if (state.kind !== 'simulation' || state.tradable !== 46 || !Number.isFinite(Date.parse(state.at))) {
      throw Error('Unexpected simulated universe or clock status.');
    }
    if (state.paused || Date.now() - Date.parse(state.at) < 300000 || new Date(state.at).getUTCHours() === 15) break;
  }
  // The catalogue is deliberately private. Use a fixed SELECT through the
  // existing management connection, with no Auth user or portfolio data.
  const [state] = await query(`
    select (select count(*)::int from sirax_brvm_simulation.training_issuers()) as issuers,
      (select string_agg(symbol,',' order by symbol) from sirax_brvm_simulation.training_issuers()
        where data->>'status'='suspended') as suspended,
      count(*)::int as quotes,
      count(*) filter (where symbol in ('SEMC','SICC'))::int as suspended_quotes
    from sirax_brvm_simulation.quotes
    where at=(select max(at) from sirax_brvm_simulation.ticks)
  `, false, 'Verify the deployed simulation catalogue');
  if (state?.issuers !== 48 || state.suspended !== 'SEMC,SICC' || state.quotes !== 46 || state.suspended_quotes !== 0) {
    throw Error('Unexpected simulated catalogue or latest quotes.');
  }
  console.log('Supabase checks passed. The connected user journey is verified manually.');
}
else if (mode === 'verify-site') {
  const base = new URL(required('DEPLOYMENT_URL'));
  if (base.protocol !== 'https:' || base.href !== base.origin + '/' || !base.hostname.endsWith('.vercel.app')) throw Error('Unexpected deployment origin.');
  const markerPath = '/simulation-release.json';
  const fetchPage = path => fetch(base.origin + path, {cache:'no-store', redirect:'manual', signal:AbortSignal.timeout(12000)});
  const expectedSha = required('GITHUB_SHA');
  let markerResponse = await fetchPage(markerPath);
  if (base.origin === site) {
    for (const wait of [3000, 6000, 12000, 24000]) {
      // The production alias can briefly serve the previous deployment after promotion.
      const previous = markerResponse.ok ? await markerResponse.clone().json().catch(() => null) : null;
      if (markerResponse.status !== 404 &&
          !(previous?.simulation === true && /^[a-f0-9]{40}$/.test(previous.sha) && previous.sha !== expectedSha)) break;
      await markerResponse.body?.cancel();
      console.log('Waiting for the Vercel production alias to serve the promoted build.');
      await delay(wait);
      markerResponse = await fetchPage(markerPath);
    }
  }
  const location = markerResponse.headers.get('location');
  let readDeployedFile;
  if (base.origin !== site && markerResponse.status === 302 && location &&
      new URL(location, base).origin === 'https://vercel.com' && new URL(location, base).pathname === '/sso-api') {
    console.log('Vercel SSO protects the candidate. Checking the deployed artifact through the scoped Vercel API.');
    readDeployedFile = await protectedVercelFiles(base.hostname);
  }
  if (!readDeployedFile && !markerResponse.ok) throw Error('Verify build identity HTTP ' + markerResponse.status);
  const markerText = readDeployedFile ? await readDeployedFile(markerPath) : await markerResponse.text();
  let marker;
  try { marker = JSON.parse(markerText); }
  catch { throw Error('Verify build identity returned invalid JSON.'); }
  if (marker?.sha !== expectedSha || marker?.simulation !== true) throw Error('Unexpected deployed build identity.');
  for (const prefix of ['/fr/portefeuille/marche-simule/', '/en/portfolio/simulated-market/']) {
    const company = prefix.startsWith('/fr') ? 'societe/' : 'company/';
    for (const suffix of ['',company,'admin/']) {
      const path = prefix + suffix;
      const page = readDeployedFile ? null : await fetchPage(path);
      const html = readDeployedFile ? await readDeployedFile(path + 'index.html') : page.ok ? await page.text() : '';
      if (!/noindex/i.test(html)) throw Error('Private route unavailable: ' + path);
    }
  }
}
else throw Error('Invalid simulation release mode.');
console.log('Simulation release step completed: ' + mode);
