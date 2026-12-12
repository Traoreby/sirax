import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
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
const simulationPasswords = roles.map(role => 'SIRAX_SIMULATION_' + role.toUpperCase() + '_PG_PASSWORD');
const cronSecret = 'SIRAX_SIMULATION_CRON_SECRET';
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
    SIRAX_SIMULATION_CATALOGUE_APPROVED: value => value === 'true',
    SIRAX_SIMULATION_SMOKE_EMAIL: /^[^\s@]+@[^\s@]+$/,
    SIRAX_SIMULATION_SMOKE_PASSWORD: null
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
  return body ? JSON.parse(body) : null;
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
      '20261211160501','20261211160503','20261211160504','20261211160506')) as applied,
      not exists (select from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where n.nspname='sirax_brvm_simulation' and c.relkind='r'
        and (not c.relrowsecurity or not c.relforcerowsecurity)) as isolated,
      not exists (select from unnest(array['anon','authenticated','service_role']) a(role_name)
        cross join pg_namespace n left join pg_proc p on p.pronamespace=n.oid
        where n.nspname='sirax_brvm_simulation'
        and (has_schema_privilege(a.role_name,n.oid,'USAGE')
          or has_function_privilege(a.role_name,p.oid,'EXECUTE'))) as private
  `, true, 'Verify simulation migrations and grants');
  if (!state?.isolated || !state.private || state.applied !== 9) throw Error('Unexpected applied versions, RLS or privileges.');
}
else if (mode === 'configure') {
  const {host,passwords,cron} = credentials();
  const secrets = roles.map(role => ({
    name: 'SIRAX_SIMULATION_' + role.toUpperCase() + '_DATABASE_URL',
    value: 'postgresql://sirax_sim_hosted_' + role + '.' + target + ':' + passwords[role] + '@' + host + ':6543/postgres'
  }));
  secrets.push({name: 'SIRAX_SIMULATION_CRON_SECRET', value: cron});
  await query('begin;\n' + roles.map(role =>
    "alter role sirax_sim_hosted_" + role + " login password '" + scram(passwords[role]) + "';").join('\n') + '\ncommit;',
    false, 'Configure simulation database logins');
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
  const cron = secret('SIRAX_SIMULATION_CRON_SECRET');
  const key = required('SIRAX_SUPABASE_PUBLISHABLE_KEY');
  const edge = apiOrigin + '/functions/v1/brvm-simulation';
  const post = (headers, value) => ({
    method:'POST', headers: {'content-type':'application/json', ...headers}, body: JSON.stringify(value)
  });
  const auth = await request(apiOrigin + '/auth/v1/token?grant_type=password', post({apikey:key}, {
    email:required('SIRAX_SIMULATION_SMOKE_EMAIL'), password:required('SIRAX_SIMULATION_SMOKE_PASSWORD')
  }), 'Smoke account authentication');
  if (!auth.access_token) throw Error('Smoke account token missing.');
  const headers = { apikey:key, origin:site, authorization:'Bearer ' + auth.access_token };
  const payload = {resource:'market', write:false, payload:{}};
  const rejected = await fetch(edge, {...post({apikey:key,origin:site},payload),signal:AbortSignal.timeout(12000)});
  if (rejected.status !== 401) throw Error('Anonymous access was not refused.');
  for (let step=0; step<7; step++) {
    const state = await request(edge + '-tick',post({'x-sirax-scheduler':cron},{}),'Run authenticated scheduler');
    if (state.kind !== 'simulation' || state.tradable !== 46 || !Number.isFinite(Date.parse(state.at))) {
      throw Error('Unexpected simulated universe or clock status.');
    }
    if (state.paused || Date.now() - Date.parse(state.at) < 300000 || new Date(state.at).getUTCHours() === 15) break;
  }
  const snapshot = await request(edge,post(headers,payload),'Read simulated market with Supabase Auth');
  if (snapshot.kind !== 'simulation' || snapshot.catalogue?.length !== 48 || snapshot.equities?.length !== 46 ||
      snapshot.catalogue.filter(row => row.status === 'suspended').map(row => row.symbol).sort().join(',') !== 'SEMC,SICC' ||
      snapshot.equities.some(row => ['SEMC','SICC'].includes(row.symbol))) throw Error('Unexpected market catalogue.');
  const legacyWallet = await fetch(apiOrigin + '/functions/v1/virtual-wallet', {
    ...post(headers,{action:'read'}), signal:AbortSignal.timeout(12000)
  });
  const wallet = await legacyWallet.json();
  if (!(legacyWallet.ok && wallet.wallet) && !(legacyWallet.status === 404 && wallet.error === 'wallet_not_found')) {
    throw Error('The existing wallet API did not return a valid authenticated response.');
  }
  const admin = await fetch(edge, {...post(headers,{...payload,resource:'admin'}),signal:AbortSignal.timeout(12000)});
  if (admin.status !== 403) throw Error('Technical smoke account must be denied administrative access.');
}
else if (mode === 'verify-site') {
  const base = new URL(required('DEPLOYMENT_URL'));
  if (base.protocol !== 'https:' || base.href !== base.origin + '/' || !base.hostname.endsWith('.vercel.app')) throw Error('Unexpected deployment origin.');
  const marker = await request(base.origin + '/simulation-release.json', { cache:'no-store' }, 'Verify build identity');
  if (marker.sha !== required('GITHUB_SHA') || marker.simulation !== true) throw Error('Unexpected deployed build identity.');
  for (const prefix of ['/fr/portefeuille/marche-simule/', '/en/portfolio/simulated-market/']) {
    const company = prefix.startsWith('/fr') ? 'societe/' : 'company/';
    for (const suffix of ['',company,'admin/']) {
      const page = await fetch(base.origin + prefix + suffix, {signal:AbortSignal.timeout(12000)});
      if (!page.ok || !/noindex/i.test(await page.text())) throw Error('Private route unavailable: ' + prefix + suffix);
    }
  }
}
else throw Error('Invalid simulation release mode.');
console.log('Simulation release step completed: ' + mode);
