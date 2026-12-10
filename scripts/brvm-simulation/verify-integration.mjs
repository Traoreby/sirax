import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { createNativeAuthAccounts, setUpNativeAuth } from './native-auth-recipe.mjs';

const migrations = [
  'supabase/migrations/20261203000000_private_requests.sql',
  'supabase/migrations/20261205195024_virtual_wallet.sql',
  'supabase/migrations/20261207090000_brvm_admin.sql',
  ...['001_local_market', '002_virtual_orders', '003_portfolio_valuations', '004_simulation_admin', '005_local_integration']
    .map(name => 'supabase/brvm-simulation/' + name + '.sql')
];

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}

export async function verifyIntegration({ psql, repo, port }) {
  const native = Boolean(process.env.SIRAX_AUTH_BIN);
  const operator = randomUUID();
  const factor = randomUUID();
  const accounts = ['a', 'b', 'operator'].map((name, i) => ({
    id: i === 2 ? operator : randomUUID(), session: randomUUID(), name,
    email: name + '@example.invalid', aal: i === 2 ? 'aal2' : 'aal1'
  }));
  const [a, b, admin] = accounts;
  const jwtSecret = randomBytes(32);
  const tokens = new Map();
  const staticRoot = join(repo, '.preview', 'sirax-integrated-site');
  const apiProbe = createServer();
  const api = await listen(apiProbe);
  await new Promise(done => apiProbe.close(done));
  const json = (res, body, status = 200) => {
    res.writeHead(status, {'Content-Type': 'application/json'});
    res.end(JSON.stringify(body));
  };
  let upstream;
  const auth = createServer(async (req, res) => {
    try {
      if (native && req.url?.startsWith('/auth/v1/')) {
        if (!upstream) return json(res, {error:'auth_starting'}, 503);
        const headers = {};
        for (const name of ['authorization','apikey','content-type','x-client-info','x-supabase-api-version']) {
          if (req.headers[name]) headers[name] = req.headers[name];
        }
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const address = new URL(upstream);
        const source = new URL(req.url, origin);
        address.pathname = source.pathname.slice('/auth/v1'.length);
        address.search = source.search;
        const response = await fetch(address, {method:req.method,headers,
          body:chunks.length ? Buffer.concat(chunks) : undefined,redirect:'manual'});
        const forwarded = {};
        for (const name of ['content-type','location','retry-after','x-sb-error-code','x-supabase-api-version']) {
          if (response.headers.has(name)) forwarded[name] = response.headers.get(name);
        }
        res.writeHead(response.status,forwarded);
        return res.end(Buffer.from(await response.arrayBuffer()));
      }
      if (req.url === '/auth/v1/user') {
        const session = tokens.get(req.headers.authorization?.slice(7));
        return session ? json(res, session.user) : json(res, {message:'Invalid fixture token'}, 401);
      }
      if (req.url?.startsWith('/auth/v1/token') && req.method === 'POST') {
        let raw = '';
        for await (const chunk of req) raw += chunk;
        const credentials = JSON.parse(raw);
        const entry = accounts.find(value => value.email === credentials.email);
        return entry && credentials.password === fixturePassword
          ? json(res, entry.auth) : json(res, {message:'Invalid fixture credentials'}, 400);
      }
      if (req.url === '/auth/v1/logout') { res.writeHead(204); return res.end(); }
      if (req.url === '/functions/v1/brvm-simulation') {
        let raw = '';
        for await (const chunk of req) raw += chunk;
        const response = await fetch(api, {method:'POST', headers: {
          Authorization: req.headers.authorization ?? '', 'Content-Type':'application/json'
        }, body:raw});
        res.writeHead(response.status, {'Content-Type':'application/json'});
        return res.end(await response.text());
      }
      if (req.url?.startsWith('/rest/v1/')) return json(res, { code:'PGRST202',message:'Not present in recipe'}, 404);
      if (req.url === '/functions/v1/brvm-admin') return json(res, { error:'not_configured' }, 403);
      const path = new URL(req.url, origin).pathname;
      if (path.includes('..') || !/^\/[a-zA-Z0-9/_\-.]*$/.test(path)) return json(res, null, 404);
      const extension = path.endsWith('/') ? 'html' : path.split('.').at(-1);
      const type = {html:'text/html',css:'text/css',js:'text/javascript',png:'image/png',svg:'image/svg+xml',webp:'image/webp'}[extension];
      const bytes = await readFile(join(staticRoot, path.endsWith('/') ? path + 'index.html' : path));
      res.writeHead(200, {'Content-Type':type ?? 'application/octet-stream'});
      res.end(bytes);
    } catch { json(res, {error:'fixture_unavailable'}, 503); }
  });
  const origin = await listen(auth);
  const fixturePassword = randomBytes(16).toString('hex');
  function sessionFor(entry, aal = entry.aal, exp = Math.floor(Date.now()/1000)+3600) {
    const encode = object => Buffer.from(JSON.stringify(object)).toString('base64url');
    const user = { id:entry.id, email:entry.email, aud:'authenticated', role:'authenticated', app_metadata:{},
      user_metadata:{}, created_at:new Date().toISOString(), factors:entry === admin ? [{id:factor, status:'verified', factor_type:'totp'}] : [] };
    const unsigned = encode({alg:'HS256',typ:'JWT'}) + '.' + encode({sub:entry.id,aud:'authenticated',
      iss:origin+'/auth/v1',aal,role:'authenticated',exp,session_id:entry.session});
    const token = unsigned + '.' + createHmac('sha256',jwtSecret).update(unsigned).digest('base64url');
    const session = { access_token:token, refresh_token:randomUUID(), token_type:'bearer',expires_in:3600,expires_at:exp,user };
    tokens.set(token, session);
    return session;
  }

  const env = { ...process.env, SUPABASE_URL:origin, SUPABASE_ANON_KEY:'sb_publishable_loopback_fixture',
    SIRAX_LOCAL_SIMULATION_ORIGIN:origin, SIRAX_SIMULATION_API_PORT:new URL(api).port,
    SIRAX_SIMULATION_ACCELERATED:'1', SIRAX_LOCAL_SIMULATION:'1', SIRAX_SITE_URL:origin,
    SIRAX_SUPABASE_URL:origin, SIRAX_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_loopback_fixture',
    SIRAX_SIMULATION_DATABASE_URL:'postgresql://sirax_fixture_api@127.0.0.1:' + port + '/sirax_sim_recipe_acceptance',
    SIRAX_SIMULATION_WORKER_DATABASE_URL:'postgresql://sirax_fixture_worker@127.0.0.1:' + port + '/sirax_sim_recipe_acceptance' };
  const children = [];
  const launch = (command, args, localEnv = {}, standaloneAuth = false) => {
    const inherited = standaloneAuth ? Object.fromEntries(Object.entries(env).filter(([name]) =>
      !/^(GOTRUE_|DATABASE_URL$|PORT$|API_EXTERNAL_URL$)/i.test(name))) : env;
    const cwd = standaloneAuth ? join(repo,'.preview','auth-native') : repo;
    const process = spawn(command, args, {cwd,env:{...inherited,...localEnv},windowsHide:true,stdio:['ignore','pipe','pipe']});
    children.push(process);
    const result = { process, log:'' };
    process.stdout.on('data', chunk => { result.log += chunk; });
    process.stderr.on('data', chunk => { result.log += chunk; });
    return result;
  };
  try {
    await psql('create role anon; create role authenticated; create role service_role;');
    if (native) upstream = await setUpNativeAuth({listen,newServer:createServer,launch,psql,dbPort:port,origin});
    else await psql(`create schema auth;
    create table auth.users(id uuid primary key,email_confirmed_at timestamptz,deleted_at timestamptz,
      is_anonymous boolean not null default false,banned_until timestamptz);
    create table auth.sessions(id uuid primary key,user_id uuid,factor_id uuid,aal text,not_after timestamptz,created_at timestamptz default now());
    create table auth.mfa_factors(id uuid primary key,user_id uuid,status text,factor_type text);`);
    for (const file of migrations) await psql(await readFile(join(repo, file), 'utf8'));
    await psql(`create role sirax_fixture_api login noinherit;
      create role sirax_fixture_worker login noinherit;
      grant sirax_sim_market_reader,sirax_sim_orders_gateway,sirax_brvm_admin_edge to sirax_fixture_api with inherit false;
      grant sirax_sim_orders_worker to sirax_fixture_worker with inherit false;`);

    for (const role of ['anon', 'authenticated', 'service_role']) {
      await assert.rejects(psql(`set role ${role}; select * from sirax_brvm_simulation.quotes;`), /permission denied/);
    }
    await assert.rejects(psql(`set role sirax_sim_orders_worker; select * from sirax_private.virtual_wallets;`), /permission denied/);
    assert.equal(await psql(`select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='sirax_brvm_simulation' and c.relkind='r' and not c.relrowsecurity;`),'0');
    assert.equal(await psql(`select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='sirax_brvm_simulation' and c.relname in ('orders','executions','positions','valuations','engine_settings','engine_events')
        and c.relforcerowsecurity;`),'6');
    await assert.rejects(psql(`set role sirax_sim_market_reader; update sirax_brvm_simulation.clock set at=now();`), /permission denied/);
    await assert.rejects(psql(`set role authenticated; select sirax_brvm_simulation.admin_engine(null,null,'read');`), /permission denied/);

    let nativeMfa;
    if (native) nativeMfa = await createNativeAuthAccounts({origin,fixturePassword,accounts,psql});
    else {
      for (const entry of accounts) {
        await psql(`insert into auth.users(id,email_confirmed_at) values ('${entry.id}',now());
          insert into auth.sessions(id,user_id,factor_id,aal) values ('${entry.session}','${entry.id}',
            ${entry === admin ? "'" + factor + "'" : 'null'},'${entry.aal}');`);
      }
      await psql(`insert into auth.mfa_factors values ('${factor}','${operator}','verified','totp');
        insert into sirax_brvm_admin.memberships(user_id,role_code,state,version) values ('${operator}','super_admin','active',1);`);
      for (const entry of accounts) entry.auth = sessionFor(entry);
    }
    const runtime = ['run','--node-modules-dir=none','--no-lock','--allow-net=127.0.0.1','--allow-env'];
    const worker = launch('deno', [...runtime, 'supabase/brvm-simulation/integration/worker.ts']);
    const gateway = launch('deno', [...runtime, 'supabase/brvm-simulation/integration/index.ts']);
    const build = launch(process.execPath, ['scripts/build.mjs']);
    const request = (session, resource, payload = {}, write = false, extras = {}, headers = {}) => fetch(api, {method:'POST',
      headers:{'Content-Type':'application/json', ...(session && {Authorization:'Bearer '+session.access_token}), ...headers},
      body:JSON.stringify({ resource, write, payload, ...extras })});
    const get = async (...params) => {
      const response = await request(...params);
      assert.equal(response.status,200,await response.clone().text());
      return response.json();
    };
    let market;
    for (let tries = 0; tries < 100; tries++) {
      if (worker.process.exitCode !== null || gateway.process.exitCode !== null) throw Error(worker.log + gateway.log);
      try {
        const response = await request(a.auth, 'market', {}, false, {symbol:'SNTS'});
        if (response.ok) { market = await response.json(); if (market.open) break; }
      } catch { /* Services are starting. */ }
      await sleep(250);
    }
    assert.ok(market?.open && market.history.length >= 20, worker.log + gateway.log);
    assert.equal(new Date(market.quotesAt).toISOString(), market.quotesAt);
    assert.equal(market.kind,'simulation');
    assert.ok(market.compositeHistory.length >= 20);
    const quote = market.equities.find(row => row.symbol === 'SNTS');
    assert.ok(quote?.availableLiquidity > 2);
    assert.equal((await request(null,'market')).status,401);
    assert.equal((await request({access_token:'invalid'},'market')).status,401);
    if (!native) assert.equal((await request(sessionFor(a,'aal1',1),'market')).status,401);
    assert.equal((await request(a.auth,'market',{},false,{}, {Origin:'https://example.invalid'})).status,403);
    const preflight = await fetch(api,{method:'OPTIONS',headers:{Origin:origin}});
    assert.equal(preflight.status,204);
    assert.equal(preflight.headers.get('access-control-allow-origin'),origin);
    assert.equal((await request(a.auth,'admin')).status,403);
    assert.equal((await request(a.auth,'admin',{action:'pause',reason:'Permission check'},true)).status,403);
    assert.equal((await request((nativeMfa?.aal1 ?? sessionFor(admin,'aal1')),'admin')).status,401);
    assert.equal((await get(admin.auth,'admin')).canConfigure,true);

    for (const entry of [a,b]) {
      const response = await get(entry.auth,'wallet',{action:'create',id:randomUUID(),amount:'1000000'},true);
      assert.equal(response.wallet.initialCapital,'1000000');
    }
    const buy = {action:'place',id:randomUUID(),symbol:'SNTS',side:'buy',kind:'market',quantity:'2'};
    const filled = await get(a.auth,'orders',buy,true);
    assert.equal(filled.status,'filled');
    assert.deepEqual(await get(a.auth,'orders',buy,true),filled);
    const ordered = await get(a.auth,'orders');
    assert.equal(ordered.orders[0].executions.length,1);
    assert.equal(Number(ordered.orders[0].executions[0].price),quote.close);
    assert.equal(ordered.positions[0].quantity,'2');
    assert.ok(Number(ordered.positions[0].pru) >= quote.close);
    const limit = await get(a.auth,'orders',{...buy,id:randomUUID(),kind:'limit',limit:'1'},true);
    assert.equal(limit.status,'pending');
    const before = await get(a.auth,'portfolio');
    assert.ok(BigInt(before.reserved)>0n);
    assert.equal(BigInt(before.cash),BigInt(before.available)+BigInt(before.reserved));
    await get(a.auth,'orders',{action:'cancel',id:limit.id},true);
    const sold = await get(a.auth,'orders',{...buy,id:randomUUID(),side:'sell',quantity:'1'},true);
    assert.equal(sold.status,'filled');
    const deposit = {action:'deposit',id:randomUUID(),amount:'10000'};
    await get(a.auth,'wallet',deposit,true);
    await get(a.auth,'wallet',deposit,true);
    const report = await get(a.auth,'portfolio');
    assert.equal(report.deposits,'10000');
    assert.equal(report.returnPercent,null);
    assert.equal(report.marks[0].quantity,'1');
    assert.equal(report.journal.filter(row => row.kind==='deposit').length,1);
    const isolated = await get(b.auth,'orders',{user:a.id},false,{user:a.id});
    assert.deepEqual(isolated.orders,[]);
    assert.deepEqual(isolated.positions,[]);
    assert.equal((await request(b.auth,'orders',{action:'cancel',id:limit.id},true)).status,404);
    await get(admin.auth,'admin',{action:'pause',reason:'Acceptance recipe'},true);
    assert.equal((await get(admin.auth,'admin')).settings.paused,true);
    await get(admin.auth,'admin',{action:'resume',reason:'Acceptance recipe'},true);
    console.log('Intégration HTTP et PostgreSQL natif : '+(native ? 'sessions Supabase Auth réelles' : 'double Auth')+
      ', CORS, marché, quotesAt ISO, achats/ventes/limite, commissions, portefeuille, TWR absent, isolation et administration vérifiés.');

    if (build.process.exitCode === null) await once(build.process,'exit');
    assert.equal(build.process.exitCode,0,build.log);
    for (const segment of ['fr/portefeuille/marche-simule/', 'fr/portefeuille/marche-simule/societe/', 'fr/portefeuille/marche-simule/admin/',
      'en/portfolio/simulated-market/', 'en/portfolio/simulated-market/company/', 'en/portfolio/simulated-market/admin/']) {
      const response = await fetch(origin+'/'+segment);
      assert.equal(response.status,200);
      assert.match(await response.text(),/noindex/);
    }
    if (process.env.SIRAX_BROWSER_BIN) {
      const { verifyBrowser } = await import('./verify-integration-browser.mjs');
      await verifyBrowser({origin,fixturePassword,email:a.email,adminEmail:admin.email,browserMfaCode:nativeMfa?.browserCode});
    }
    if (nativeMfa) {
      await nativeMfa.revokeAdmin();
      const denied = await request(admin.auth,'admin');
      assert.ok([401,403].includes(denied.status),'Une session opérateur révoquée doit être refusée');
      console.log('Session opérateur révoquée par Supabase Auth : accès administratif immédiatement refusé.');
    }
  } finally {
    for (const child of children) if (child.exitCode === null) child.kill();
    await new Promise(done => auth.close(done));
  }
}
