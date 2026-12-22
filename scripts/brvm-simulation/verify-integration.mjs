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
  'supabase/brvm-data-pilot/002_issuer_catalogue.sql',
  ...['001_local_market', '002_virtual_orders', '003_portfolio_valuations', '004_simulation_admin', '005_local_integration', '006_instrument_universe', '007_order_review', '009_account_history']
    .map(name => 'supabase/brvm-simulation/' + name + '.sql')
];

async function listen(server, port = 0) {
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}

export async function verifyIntegration({ psql, repo, port }) {
  const cataloguePreview = process.argv.includes('--catalogue-preview');
  const simulationPreview = process.argv.includes('--simulation-preview');
  const native = Boolean(process.env.SIRAX_AUTH_BIN);
  const operator = randomUUID();
  const factor = randomUUID();
  const accounts = ['a', 'b', 'operator', 'editor', 'reviewer'].map((name, i) => ({
    id: i === 2 ? operator : randomUUID(), session: randomUUID(), name,
    email: name + '@example.invalid', aal: i >= 2 ? 'aal2' : 'aal1',
    factor: i === 2 ? factor : randomUUID()
  }));
  const [a, b, admin, editor, reviewer] = accounts;
  const claims = session => JSON.parse(Buffer.from(session.access_token.split('.')[1], 'base64url'));
  const literal = value => `convert_from(decode('${Buffer.from(JSON.stringify(value)).toString('hex')}','hex'),'UTF8')::jsonb`;
  const asAuthenticated = async (session, query) => {
    const result = await psql(`begin; set local role authenticated;
      do $$ begin perform set_config('request.jwt.claims',${literal(claims(session))}::text,true); end $$;
      ${query}; commit;`);
    return JSON.parse(result);
  };
  const rpc = (session, name, ...args) => {
    const values = args.map(value => typeof value==='number' ? String(value) :
      typeof value==='string' ? `(${literal(value)} #>> '{}')` : literal(value));
    return asAuthenticated(session,`select coalesce(public.sirax_brvm_catalogue_${name}(${values.join(',')})::text,'null')`);
  };
  const jwtSecret = randomBytes(32);
  const tokens = new Map();
  const staticRoot = join(repo, '.preview', 'sirax-integrated-site-' + port);
  const apiProbe = createServer();
  const api = await listen(apiProbe);
  await new Promise(done => apiProbe.close(done));
  const json = (res, body, status = 200) => {
    res.writeHead(status, {'Content-Type': 'application/json'});
    res.end(JSON.stringify(body));
  };
  let upstream;
  const authSpans = [];
  const auth = createServer(async (req, res) => {
    try {
      if (native && req.url?.startsWith('/auth/v1/')) {
        const started = performance.now();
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
        const headersAt = performance.now();
        const body = Buffer.from(await response.arrayBuffer());
        authSpans.push({endpoint:address.pathname, status:response.status,
          upstreamMs:Math.round(headersAt-started), bodyMs:Math.round(performance.now()-headersAt)});
        res.writeHead(response.status,forwarded);
        return res.end(body);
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
        const timing = response.headers.get('server-timing');
        res.writeHead(response.status, {'Content-Type':'application/json', ...(timing && {'Server-Timing':timing})});
        return res.end(await response.text());
      }
      if (req.method==='POST' && /^\/rest\/v1\/rpc\/sirax_brvm_catalogue_(list|company)$/.test(req.url ?? '')) {
        const token = req.headers.authorization?.slice(7);
        const session = token && (native
          ? (await fetch(upstream+'/user',{headers:{Authorization:'Bearer '+token}})).ok && {access_token:token}
          : tokens.get(token));
        if (!session) return json(res,{error:'fixture_session_required'},401);
        let raw='';
        for await (const chunk of req) raw+=chunk;
        const p = JSON.parse(raw);
        const list = req.url.endsWith('_list');
        const result = list
          ? await rpc(session,'list',p.p_query ?? '',p.p_sector ?? '',p.p_segment ?? '',p.p_status ?? '',p.p_offset ?? 0,p.p_limit ?? 20)
          : await rpc(session,'company',p.p_symbol,p.p_section ?? 'presentation');
        return json(res,result);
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
  const origin = await listen(auth, simulationPreview ? 4187 : cataloguePreview ? 4186 : 0);
  const fixturePassword = cataloguePreview || simulationPreview ? 'Sirax-Recette-BRVM-2026!' : randomBytes(16).toString('hex');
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
    SIRAX_SIMULATION_RECIPE_ID:String(port),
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
      assert.equal(await psql(`select has_function_privilege('${role}',
        'sirax_brvm_simulation.estimate_order(uuid,text,text,text,bigint,numeric,boolean)', 'EXECUTE');`),'f');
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
            ${entry.aal==='aal2' ? "'" + entry.factor + "'" : 'null'},'${entry.aal}');`);
        if (entry.aal==='aal2') await psql(`insert into auth.mfa_factors values ('${entry.factor}','${entry.id}','verified','totp');`);
      }
      await psql(`insert into sirax_brvm_admin.memberships(user_id,role_code,state,version) values ('${operator}','super_admin','active',1);`);
      for (const entry of accounts) entry.auth = sessionFor(entry);
    }
    await psql(`insert into sirax_brvm_admin.memberships(user_id,role_code,state,version)
      values ('${editor.id}','editor','active',1),('${reviewer.id}','reviewer','active',1);`);
    const command = (entry, action, payload) => rpc(entry.auth,'command',action,'Recette catalogue',payload);
    const list = (p_query='', p_sector='', p_segment='', p_status='', p_offset=0, p_limit=50) =>
      rpc(a.auth,'list',p_query,p_sector,p_segment,p_status,p_offset,p_limit);
    const fixture = JSON.parse(await readFile(join(repo,'supabase/brvm-data-pilot/fixtures/catalogue-2026-12-09.json'),'utf8'));
    assert.equal((await list()).length,0);
    await assert.rejects(command(a,'read',{}));
    await assert.rejects(psql('set role authenticated; select * from sirax_brvm_catalogue.entries'),/permission denied/);
    const right = await command(admin,'register_right',{source:fixture.source,reference:'Autorisation fictive · recette locale',expiresAt:'2099-12-31T00:00:00Z'});
    const draft = {rightId:right.id,observedOn:fixture.observedOn,records:fixture.records};
    await assert.rejects(command(editor,'draft',{...draft,records:[...draft.records,draft.records[0]]}));
    const revision = await command(editor,'draft',draft);
    await assert.rejects(command(admin,'publish',revision));
    await assert.rejects(command(editor,'approve',revision));
    await command(reviewer,'approve',revision);
    await assert.rejects(command(reviewer,'publish',revision));
    await command(admin,'publish',revision);
    await assert.rejects(command(admin,'publish',revision));
    const issuers = await list();
    assert.equal(issuers.length,48);
    assert.equal(new Set(issuers.map(entry=>entry.symbol)).size,48);
    assert.equal(new Set(issuers.map(entry=>entry.sector)).size,7);
    assert.equal((await list('','','P')).length,12);
    assert.equal((await list('','','M')).length,36);
    assert.deepEqual((await list('','','','suspended')).map(entry=>entry.symbol),['SEMC','SICC']);
    assert.equal((await list('unilever'))[0].sessionStatus,'not_quoted');
    assert.equal((await list('air liquide'))[0].symbol,'SIVC');
    assert.equal((await list('ÉCOBANK','FIN','P'))[0].symbol,'ECOC');
    assert.equal((await list('','','','',40,20)).length,8);
    const profiles = await asAuthenticated(a.auth,`select jsonb_agg(
      public.sirax_brvm_catalogue_company(issuer->>'symbol','presentation')->>'symbol' order by issuer->>'symbol')
      from jsonb_array_elements(public.sirax_brvm_catalogue_list(p_limit=>50)) issuer`);
    assert.deepEqual(profiles,issuers.map(issuer=>issuer.symbol));
    assert.deepEqual(await rpc(a.auth,'company','BICB','financials'),{symbol:'BICB'});
    assert.ok(!(await rpc(a.auth,'company','SNTS','market')).name);
    assert.equal((await psql('select count(*) from sirax_brvm_catalogue.audit;')),'4');
    console.log('Catalogue : 48 fiches, filtres, pagination, accès privé et publication par trois acteurs vérifiés.');
    const build = launch(process.execPath, ['scripts/build.mjs']);
    if (cataloguePreview) {
      if (build.process.exitCode === null) await once(build.process,'exit',{signal:AbortSignal.timeout(90_000)});
      assert.equal(build.process.exitCode,0,build.log);
      console.log('Prévisualisation du catalogue prête sur '+origin);
      await once(auth,'close');
      return;
    }
    const runtime = ['run','--node-modules-dir=none','--no-lock','--allow-net=127.0.0.1','--allow-env'];
    const worker = launch('deno', [...runtime, 'supabase/brvm-simulation/integration/worker.ts']);
    const gateway = launch('deno', [...runtime, 'supabase/brvm-simulation/integration/index.ts']);
    const request = (session, resource, payload = {}, write = false, extras = {}, headers = {}) => fetch(api, {method:'POST',
      signal:AbortSignal.timeout(15_000),
      headers:{'Content-Type':'application/json', ...(session && {Authorization:'Bearer '+session.access_token}), ...headers},
      body:JSON.stringify({ resource, write, payload, ...extras })});
    const orderSamples = [];
    const get = async (...params) => {
      const started = performance.now();
      const response = await request(...params);
      assert.equal(response.status,200,await response.clone().text());
      const result = await response.json();
      if (params[1] === 'orders' && params[3]) {
        const stages = Object.fromEntries([...(response.headers.get('server-timing') ?? '').matchAll(/(\w+);dur=([\d.]+)/g)]
          .map(([,name,ms])=>[name,Number(ms)]));
        orderSamples.push({action:params[2].action, ms:Math.round(performance.now()-started), stages});
      }
      return result;
    };
    async function activateOtherInstruments() {
      const symbols = issuers.filter(row=>row.status==='listed' && !['SNTS','BICB'].includes(row.symbol)).map(row=>row.symbol);
      assert.ok(symbols.every(symbol=>/^[A-Z0-9]+$/.test(symbol)));
      const session = claims(admin.auth).session_id;
      assert.match(session,/^[0-9a-f-]{36}$/i);
      return psql(`begin; set local role sirax_brvm_admin_edge;
        select sirax_brvm_simulation.admin_instruments('${admin.id}','${session}','enable',s.symbol,'Recette du catalogue complet')
        from unnest(array[${symbols.map(symbol=>"'"+symbol+"'").join(',')}]) s(symbol); commit;`);
    }
    async function moveToNextOpen() {
      await psql("update sirax_brvm_simulation.clock set at=(((at at time zone 'UTC')::date+time '15:00') at time zone 'UTC') where id=1;");
    }
    let market;
    for (let tries = 0; tries < 100; tries++) {
      if (worker.process.exitCode !== null || gateway.process.exitCode !== null) throw Error(worker.log + gateway.log);
      try {
        const response = await request(a.auth, 'market', {}, false, {symbol:'SNTS'});
        if (response.ok) {
          market = await response.json();
          if (market.open && market.equities.some(row=>row.symbol==='SNTS' && row.availableLiquidity>2)) break;
        }
      } catch { /* Services are starting. */ }
      await sleep(250);
    }
    assert.ok(market?.open && market.history.length >= 20, worker.log + gateway.log);
    assert.equal(new Date(market.quotesAt).toISOString(), market.quotesAt);
    assert.equal(market.kind,'simulation');
    assert.ok(market.compositeHistory.length >= 20);
    const readSamples = [];
    const authBeforeReads = authSpans.length;
    for (let i=0; i<20; i++) {
      for (const view of (i % 2 ? ['summary','full'] : ['full','summary'])) {
        const start = performance.now();
        const response = await request(a.auth,'market',{view},false,{symbol:'SNTS'});
        assert.equal(response.status,200,await response.clone().text());
        assert.match(response.headers.get('cache-control'), /no-store/);
        const json = await response.text();
        const result = JSON.parse(json);
        if (view === 'summary') {
          assert.deepEqual(result.equities.map(row=>row.symbol),['SNTS']);
          assert.equal(result.history.length + result.compositeHistory.length,0);
        }
        const stages = Object.fromEntries([...(response.headers.get('server-timing') ?? '').matchAll(/(\w+);dur=([\d.]+)/g)]
          .map(([,name,ms])=>[name,Number(ms)]));
        readSamples.push({view, ms:Math.round(performance.now()-start), bytes:Buffer.byteLength(json), stages});
      }
    }
    for (const symbol of ['SNTS', null]) {
      const result = await get(a.auth,'market',{view:'history'},false,{symbol});
      assert.equal(Object.hasOwn(result,'equities'),false);
      assert.ok((symbol ? result.history : result.compositeHistory).length>=20);
      assert.equal((symbol ? result.compositeHistory : result.history).length,0);
    }
    assert.equal((await request(a.auth,'market',{view:'unsupported'})).status,400);
    assert.equal((await request(null,'market',{view:'summary'})).status,401);
    const stats = values => {
      const sorted = [...values].sort((left,right)=>left-right);
      return {p50:sorted[Math.ceil(sorted.length*.5)-1],p95:sorted[Math.ceil(sorted.length*.95)-1],max:sorted.at(-1)};
    };
    console.log('Recette HTTP locale · lecture de fiche complète et légère : '+JSON.stringify(['full','summary'].map(view=>{
      const samples = readSamples.filter(sample=>sample.view===view);
      return {view,n:samples.length,http:stats(samples.map(sample=>sample.ms)),bytes:stats(samples.map(sample=>sample.bytes)),
        stages:Object.fromEntries(Object.keys(samples[0].stages).map(name=>
          [name,stats(samples.map(sample=>sample.stages[name]))]))};
    })));
    if (native) {
      const measured = authSpans.slice(authBeforeReads);
      const header = JSON.parse(Buffer.from(a.auth.access_token.split('.')[0],'base64url'));
      assert.equal(header.alg,process.env.SIRAX_RECIPE_ES256 === '1' ? 'ES256' : 'HS256');
      console.log('Auth natif pendant les lectures directes : '+JSON.stringify({
        alg:header.alg, jwks:authSpans.filter(span=>span.endpoint.endsWith('/jwks.json')).map(({status,upstreamMs})=>({status,upstreamMs})),
        endpoints:[...new Set(measured.map(span=>span.endpoint))].map(endpoint=>{
          const group = measured.filter(span=>span.endpoint===endpoint);
          return {endpoint,n:group.length,upstream:stats(group.map(span=>span.upstreamMs)),body:stats(group.map(span=>span.bodyMs))};
        })
      }));
    }
    if (nativeMfa) {
      assert.equal((await request(nativeMfa.aal1,'market',{view:'summary'})).status,401);
      assert.equal((await request(admin.auth,'market',{view:'summary'})).status,200);
      console.log('Ouverture protégée du marché : session AAL1 avec TOTP vérifié refusée, session AAL2 acceptée.');
    }
    if (process.argv.includes('--auth-probe')) {
      assert.ok(native, 'The Auth probe requires a native Supabase Auth instance.');
      const revokedSession = claims(b.auth).session_id;
      assert.match(revokedSession,/^[0-9a-f-]{36}$/i);
      await psql(`delete from auth.sessions where id='${revokedSession}' and user_id='${b.id}';`);
      assert.equal((await request(b.auth,'market',{view:'summary'})).status,401);
      console.log('Lecture après révocation refusée, vérification JWT et session active conservées.');
      return;
    }
    const quote = market.equities.find(row => row.symbol === 'SNTS');
    assert.ok(quote?.availableLiquidity > 2);
    if (nativeMfa) {
      for (const resource of ['wallet','orders','portfolio']) {
        assert.equal((await request(nativeMfa.aal1,resource)).status,401);
      }
    }
    assert.equal((await request(null,'market')).status,401);
    assert.equal((await request(null,'market',{view:'access'})).status,401);
    assert.deepEqual(await get(a.auth,'market',{view:'access'}),{kind:'simulation',allowed:true});
    if (nativeMfa) assert.equal((await request(nativeMfa.aal1,'market',{view:'access'})).status,401);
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
    if (simulationPreview) {
      await get(admin.auth,'instruments',{action:'enable',symbol:'BICB',reason:'Recette du catalogue complet'},true);
      await activateOtherInstruments();
      await moveToNextOpen();
      for (let poll=0;poll<75;poll++) {
        market = await get(a.auth,'market');
        if (market.equities.filter(row=>row.tradable).length===46) break;
        await sleep(500);
      }
      assert.equal(market.equities.filter(row=>row.tradable).length,46);
      if (build.process.exitCode === null) await once(build.process,'exit',{signal:AbortSignal.timeout(90_000)});
      assert.equal(build.process.exitCode,0,build.log);
      console.log('Prévisualisation du Marché simulé prête sur '+origin+' · 46 titres actifs');
      await once(auth,'close');
      return;
    }

    for (const entry of [a,b]) {
      const response = await get(entry.auth,'wallet',{action:'create',id:randomUUID(),amount:'1000000'},true);
      assert.equal(response.wallet.initialCapital,'1000000');
    }
    const deposit = {action:'deposit',id:randomUUID(),amount:'10000'};
    await get(a.auth,'wallet',deposit,true);
    await get(a.auth,'wallet',deposit,true);
    const buy = {action:'place',id:randomUUID(),symbol:'SNTS',side:'buy',kind:'market',quantity:'2'};
    const estimate = (session, ticket) => get(session,'orders',{...ticket,action:'estimate'},true);
    const boughtEstimate = await estimate(a.auth,buy);
    assert.equal(boughtEstimate.reason,null);
    assert.equal(BigInt(boughtEstimate.turnover),2n*BigInt(boughtEstimate.reference));
    assert.equal(BigInt(boughtEstimate.fee),(BigInt(boughtEstimate.turnover)+499n)/500n);
    assert.equal(BigInt(boughtEstimate.net),BigInt(boughtEstimate.turnover)+BigInt(boughtEstimate.fee));
    assert.deepEqual((await get(a.auth,'orders')).orders,[]);
    assert.equal((await estimate(b.auth,{...buy,side:'sell'})).reason,'insufficient_units');
    assert.equal((await estimate(b.auth,{...buy,quantity:'1000000000'})).reason,'insufficient_cash');
    const filled = await get(a.auth,'orders',buy,true);
    assert.equal(filled.status,'filled');
    assert.deepEqual(await get(a.auth,'orders',buy,true),filled);
    const ordered = await get(a.auth,'orders');
    assert.equal(ordered.orders[0].executions.length,1);
    const chargedPrice = await psql(`select q.price from sirax_brvm_simulation.executions x
      join sirax_brvm_simulation.quotes q on q.at=x.at and q.symbol=x.symbol where x.order_id='${buy.id}';`);
    assert.equal(ordered.orders[0].executions[0].price,chargedPrice);
    assert.equal(ordered.positions[0].quantity,'2');
    assert.ok(Number(ordered.positions[0].pru) >= Number(chargedPrice));
    const limitEstimate = await estimate(a.auth,{...buy,kind:'limit',limit:'1'});
    assert.equal(limitEstimate.price,'1');
    assert.equal(limitEstimate.net,'3');
    const limit = await get(a.auth,'orders',{...buy,id:randomUUID(),kind:'limit',limit:'1'},true);
    assert.equal(limit.status,'pending');
    const before = await get(a.auth,'portfolio');
    assert.ok(BigInt(before.reserved)>0n);
    assert.equal(BigInt(before.cash),BigInt(before.available)+BigInt(before.reserved));
    await get(a.auth,'orders',{action:'cancel',id:limit.id},true);
    const sold = await get(a.auth,'orders',{...buy,id:randomUUID(),side:'sell',quantity:'1'},true);
    assert.equal(sold.status,'filled');
    const report = await get(a.auth,'portfolio');
    assert.equal(report.deposits,'10000');
    assert.equal(report.returnPercent,null);
    assert.equal(report.marks[0].quantity,'1');
    assert.equal(report.journal.filter(row => row.kind==='deposit').length,1);
    const isolated = await get(b.auth,'orders',{user:a.id},false,{user:a.id});
    assert.deepEqual(isolated.orders,[]);
    assert.deepEqual(isolated.positions,[]);
    assert.equal((await request(b.auth,'orders',{action:'cancel',id:limit.id},true)).status,404);
    const records = await get(a.auth,'order-history',{});
    assert.equal(records.rows.length,3);
    assert.equal(records.next,null);
    assert.ok(records.rows.every(row=>!Object.hasOwn(row,'user_id') && !Object.hasOwn(row,'executions')));
    const buys=await get(a.auth,'order-history',{side:'buy',status:'filled'});
    assert.equal(buys.rows.length,1);
    assert.equal(buys.rows[0].id,buy.id);
    assert.equal(buys.rows[0].average_price,Number(chargedPrice).toFixed(2));
    const detail=await get(a.auth,'order-detail',{id:buy.id});
    assert.equal(detail.executions.length,1);
    assert.equal(detail.executions[0].price,chargedPrice);
    assert.equal((await request(b.auth,'order-detail',{id:buy.id})).status,404);
    assert.equal((await request(null,'order-history',{})).status,401);
    assert.equal((await request(a.auth,'order-history',{from:'2026-02-30'})).status,400);
    assert.equal((await get(a.auth,'order-history',{from:'2099-01-01'})).rows.length,0);
    const cash = await get(a.auth,'cash-statement',{});
    assert.equal(cash.rows.length,4);
    const debit = await get(a.auth,'cash-statement',{direction:'debit',query:'SNTS'});
    assert.equal(debit.rows.length,1);
    assert.equal(debit.rows[0].order_id,buy.id);
    assert.equal(debit.rows[0].price,chargedPrice);
    assert.equal(BigInt(debit.rows[0].balance_before)+BigInt(debit.rows[0].amount),BigInt(debit.rows[0].balance_after));
    assert.equal((await get(b.auth,'cash-statement',{query:buy.id})).rows.length,0);
    await psql(`select count(sirax_brvm_simulation.place_order('${b.id}',gen_random_uuid(),'SNTS','buy','limit',
      1000000000,1000000000,false)) from generate_series(1,23);`);
    await psql(`select count(sirax_brvm_simulation.fund_portfolio('${b.id}','deposit',gen_random_uuid(),'1000'))
      from generate_series(1,23);`);
    for (const [resource,filter] of [['order-history',{status:'rejected'}],['cash-statement',{kind:'deposit'}]]) {
      const page=await get(b.auth,resource,filter);
      assert.equal(page.rows.length,20);
      assert.ok(page.next);
      const older=await get(b.auth,resource,filter,false,{before:page.next});
      assert.equal(older.rows.length,3);
      assert.equal(older.next,null);
      assert.equal(new Set([...page.rows,...older.rows].map(row=>row.id)).size,23);
    }
    console.log('Historique et relevé : filtres serveur, détail privé, pagination sur 23 écritures, commissions et soldes vérifiés.');
    console.log('Recette HTTP locale · latence des ordres (ms) : '+JSON.stringify(orderSamples));
    await get(admin.auth,'admin',{action:'pause',reason:'Acceptance recipe'},true);
    assert.equal((await get(admin.auth,'admin')).settings.paused,true);
    await get(admin.auth,'admin',{action:'resume',reason:'Acceptance recipe'},true);
    console.log('Intégration HTTP et PostgreSQL natif : '+(native ? 'sessions Supabase Auth réelles' : 'double Auth')+
      ', CORS, marché, quotesAt ISO, achats/ventes/limite, commissions, portefeuille, TWR absent, isolation et administration vérifiés.');

    const instrument = (session, action, symbol) =>
      request(session,'instruments',{action,symbol,reason:'Recette activation'},true);
    const newOrder = {...buy,id:randomUUID(),symbol:'BICB',quantity:'1'};
    assert.equal((await instrument(a.auth,'enable','BICB')).status,403);
    assert.equal((await instrument(admin.auth,'enable','SEMC')).status,409);
    assert.equal((await request(b.auth,'orders',newOrder,true)).status,409);
    const scheduled = await instrument(admin.auth,'enable','BICB');
    assert.equal(scheduled.status,200,await scheduled.clone().text());
    const activation = await scheduled.json();
    assert.equal((await request(b.auth,'orders',newOrder,true)).status,409);
    await activateOtherInstruments();

    const historicCutoff = await psql('select max(at) from sirax_brvm_simulation.ticks;');
    const priorSonatel = () => psql(`select md5(string_agg(q::text,',' order by at)) from sirax_brvm_simulation.quotes q
      where symbol='SNTS' and at<= '${historicCutoff}';`);
    const beforeActivation = await priorSonatel();
    const priorOrders = await get(a.auth,'orders');
    const priorCash = await get(a.auth,'wallet');
    // Move only the temporary test clock. The real worker generates the first new session tick.
    await moveToNextOpen();
    let newMarket;
    for (let poll=0;poll<75;poll++) {
      newMarket = await get(b.auth,'market',{},false,{symbol:'BICB'});
      if (newMarket.equities.some(row=>row.symbol==='BICB' && row.tradable && row.availableLiquidity>0)) break;
      await sleep(500);
    }
    const newQuote = newMarket.equities.find(row=>row.symbol==='BICB');
    assert.ok(newQuote?.tradable && newQuote.availableLiquidity>0,worker.log);
    assert.deepEqual(newMarket.equities.filter(row=>row.tradable).map(row=>row.symbol).sort(),
      issuers.filter(row=>row.status==='listed').map(row=>row.symbol).sort());
    assert.equal(newMarket.quotesAt.slice(0,10),activation.startsOn);
    assert.equal(newMarket.universeVersion,2);
    if (native && process.env.SIRAX_BROWSER_PERFORMANCE === '1') {
      const samples = [];
      const startAuth = authSpans.length;
      for (let i=0; i<20; i++) {
        const start = performance.now();
        const response = await request(a.auth,'market',{view:'summary'});
        const headersAt = performance.now();
        const snapshot = await response.json();
        assert.equal(response.status,200);
        assert.equal(snapshot.equities.filter(row=>row.tradable).length,46);
        assert.equal(snapshot.compositeHistory.length,0);
        const stages = Object.fromEntries([...(response.headers.get('server-timing') ?? '').matchAll(/(\w+);dur=([\d.]+)/g)]
          .map(([,name,ms])=>[name,Number(ms)]));
        samples.push({...stages,headers:Math.round(headersAt-start),total:Math.round(performance.now()-start)});
      }
      console.log('Marché principal 46 titres : '+JSON.stringify({n:samples.length,
        timing:Object.fromEntries(Object.keys(samples[0]).map(key=>[key,stats(samples.map(sample=>sample[key]))])),
        authCalls:authSpans.slice(startAuth).map(span=>span.endpoint).reduce((counts,key)=>({...counts,[key]:(counts[key]??0)+1}),{})}));
    }
    assert.equal(await priorSonatel(),beforeActivation);
    assert.deepEqual(await get(a.auth,'orders'),priorOrders);
    assert.deepEqual(await get(a.auth,'wallet'),priorCash);
    const concurrent = await Promise.all([get(b.auth,'orders',newOrder,true),get(b.auth,'orders',newOrder,true)]);
    assert.equal(concurrent[0].status,'filled');
    assert.deepEqual(concurrent[0],concurrent[1]);
    const newOrders = await get(b.auth,'orders');
    assert.equal(newOrders.orders[0].executions.length,1);
    const confirmedPrice = await psql(`select q.price from sirax_brvm_simulation.executions x
      join sirax_brvm_simulation.quotes q on q.at=x.at and q.symbol='BICB' where x.order_id='${newOrder.id}';`);
    assert.equal(newOrders.orders[0].executions[0].price,confirmedPrice);
    const pendingNew = await get(b.auth,'orders',{...newOrder,id:randomUUID(),kind:'limit',limit:'1'},true);
    assert.equal(pendingNew.status,'pending');
    assert.ok(BigInt((await get(b.auth,'portfolio')).reserved)>0n);
    const disabled = await instrument(admin.auth,'disable','BICB');
    assert.equal(disabled.status,200,await disabled.clone().text());
    assert.equal((await get(b.auth,'portfolio')).reserved,'0');
    assert.equal((await request(b.auth,'orders',{...newOrder,id:randomUUID()},true)).status,409);
    assert.deepEqual(await get(b.auth,'orders',newOrder,true),concurrent[0]);
    assert.equal((await get(b.auth,'orders')).positions[0].quantity,'1');
    assert.equal(await priorSonatel(),beforeActivation);
    console.log('Univers simulé : activation à l’ouverture, version du Composite, historique Sonatel intact, idempotence concurrente et désactivation vérifiés.');

    if (build.process.exitCode === null) {
      await once(build.process,'exit',{signal:AbortSignal.timeout(60_000)});
    }
    assert.equal(build.process.exitCode,0,build.log);
    for (const segment of ['fr/portefeuille/marche-simule/', 'fr/portefeuille/marche-simule/societe/', 'fr/portefeuille/marche-simule/admin/',
      'en/portfolio/simulated-market/', 'en/portfolio/simulated-market/company/', 'en/portfolio/simulated-market/admin/']) {
      const response = await fetch(origin+'/'+segment,{signal:AbortSignal.timeout(10_000)});
      assert.equal(response.status,200);
      assert.match(await response.text(),/noindex/);
    }
    if (process.env.SIRAX_BROWSER_BIN) {
      const { verifyBrowser } = await import('./verify-integration-browser.mjs');
      await verifyBrowser({origin,fixturePassword,email:a.email,adminEmail:admin.email,browserMfaCode:nativeMfa?.browserCode});
    }
    await psql(`update sirax_brvm_catalogue.rights set expires_at=statement_timestamp() where id='${right.id}';`);
    assert.deepEqual(await list(),[]);
    await command(admin,'revoke_right',right);
    assert.deepEqual(await list(),[]);
    assert.equal(await rpc(a.auth,'company','BICB','presentation'),null);
    assert.ok((await get(b.auth,'market')).equities.some(row=>row.symbol==='SNTS'));
    console.log('Catalogue : expiration et révocation des droits vérifiées, Sonatel reste accessible dans le simulateur.');
    const retailSession = claims(b.auth).session_id;
    assert.match(retailSession,/^[0-9a-f-]{36}$/i);
    await psql(`delete from auth.sessions where id='${retailSession}' and user_id='${b.id}';`);
    for (const resource of ['wallet','orders','portfolio']) {
      assert.equal((await request(b.auth,resource)).status,401);
    }
    assert.equal((await request(b.auth,'market',{view:'summary'})).status,401);
    assert.equal((await request(b.auth,'market',{view:'access'})).status,401);
    console.log('Session client révoquée : lecture du marché et accès aux ordres refusés malgré le jeton précédemment émis.');
    if (nativeMfa) {
      await nativeMfa.revokeAdmin();
      const denied = await request(admin.auth,'admin');
      assert.ok([401,403].includes(denied.status),'Une session opérateur révoquée doit être refusée');
      console.log('Session opérateur révoquée par Supabase Auth : accès administratif immédiatement refusé.');
    }
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    for (const child of children) if (child.exitCode === null) child.kill();
    await new Promise(done => { auth.close(done); auth.closeAllConnections(); });
  }
}
