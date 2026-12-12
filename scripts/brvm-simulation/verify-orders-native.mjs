import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';

const binaries = process.env.SIRAX_PG_BIN;
if (!binaries) throw new Error('Set SIRAX_PG_BIN to the bin directory of a native PostgreSQL 16+ installation.');
const suffix = process.platform === 'win32' ? '.exe' : '';
const executable = name => resolve(binaries, name + suffix);
const repo = fileURLToPath(new URL('../../',import.meta.url));
const scratch = await mkdtemp(join(tmpdir(),'sirax-native-orders-'));
const cluster = join(scratch,'pgdata');
const portProbe = createServer();
portProbe.listen(0,'127.0.0.1');
await once(portProbe,'listening');
const port = portProbe.address().port;
await new Promise(done=>portProbe.close(done));

function run(name,args,input) {
  return new Promise((done,fail)=>{
    const child = spawn(executable(name),args,{windowsHide:true,stdio:['pipe','pipe','pipe']});
    let output='',errors='';
    child.stdout.on('data',data=>{output+=data;});
    child.stderr.on('data',data=>{errors+=data;});
    child.stdin.on('error',()=>{});
    child.on('error',fail);
    child.on('close',code=>code===0 ? done(output.trim()) : fail(new Error(errors || name+' failed')));
    child.stdin.end(input);
  });
}
const psqlArgs = ['-X','-q','-A','-t','-w','-v','ON_ERROR_STOP=1',
  '-h','127.0.0.1','-p',String(port),'-U','postgres','-d','postgres'];
const psql = sql => run('psql',psqlArgs,"set statement_timeout='15s';\n"+sql);
const delay = ms => new Promise(done=>setTimeout(done,ms));

// Hold the first transaction until PostgreSQL confirms that the other
// connection is actually waiting on it. Promise.all alone can pass in series.
async function contend(first, second) {
  const holder = spawn(executable('psql'),psqlArgs,{windowsHide:true,stdio:['pipe','pipe','pipe']});
  let output='', errors='';
  holder.stdout.on('data',data=>{output+=data;});
  holder.stderr.on('data',data=>{errors+=data;});
  holder.stdin.on('error',()=>{});
  const finished = new Promise((done,fail)=>{
    holder.on('error',fail);
    holder.on('close',code=>code===0 ? done(output.split(/\r?\n/).filter(line=>line!=='sirax_locked').join('\n').trim())
      : fail(new Error(errors || 'Holder psql failed')));
  });
  void finished.catch(()=>{});
  let waiter;
  try {
    holder.stdin.write("set application_name='sirax_holder'; set statement_timeout='15s'; begin;\n"+
      first+"\nselect 'sirax_locked';\n");
    for(let i=0;i<40 && !output.includes('sirax_locked');i++) {
      if(holder.exitCode!==null) await finished;
      await delay(50);
    }
    assert.ok(output.includes('sirax_locked'), 'First PostgreSQL session did not acquire its locks');
    waiter = psql("set application_name='sirax_waiter'; begin;\n"+second+"\ncommit;");
    void waiter.catch(()=>{});
    let blocked = false;
    for(let i=0;i<40;i++){
      blocked = await psql(`select exists(select 1 from pg_stat_activity w join pg_stat_activity h
        on h.pid=any(pg_blocking_pids(w.pid))
        where w.application_name='sirax_waiter' and h.application_name='sirax_holder'
          and w.wait_event_type='Lock');`) === 't';
      if(blocked) break;
      await delay(50);
    }
    assert.ok(blocked, 'PostgreSQL did not observe lock contention between the two sessions');
    holder.stdin.end('commit;\n');
    return await Promise.all([finished,waiter]);
  } finally {
    if(!holder.stdin.writableEnded) holder.stdin.end('rollback;\n');
    await Promise.allSettled([finished,waiter]);
  }
}
const userA = '10000000-0000-0000-0000-000000000001';
const userB = '10000000-0000-0000-0000-000000000002';
const id = n=>'20000000-0000-0000-0000-'+String(n).padStart(12,'0');
const place = (user,n,kind,quantity,limit = 'null',side = 'buy') =>
  `select sirax_brvm_simulation.place_order('${user}','${id(n)}','SNTS','${side}','${kind}',${quantity},${limit},false);`;
const gateway = sql => `set local role sirax_sim_orders_gateway; ${sql}`;
let server;
try {
  await run('initdb',['--pgdata',cluster,'--auth=trust','--username=postgres','--encoding=UTF8','--no-locale']);
  server = spawn(executable('postgres'),[
    '-D',cluster,'-h','127.0.0.1','-p',String(port),'-k',''
  ],{windowsHide:true,stdio:['ignore','ignore','pipe']});
  let serverErrors = '', launchError, connectionError;
  server.stderr.on('data', chunk => { serverErrors = (serverErrors + chunk).slice(-8192); });
  server.on('error', error => { launchError = error; });
  let connected = false;
  for(let i=0;i<40 && server.exitCode===null && server.signalCode===null && !launchError;i++) {
    try {
      const target = await psql('show data_directory;');
      assert.equal(resolve(target),resolve(cluster));
      connected = true;
      break;
    } catch (error) {
      if (error.code === 'ERR_ASSERTION') throw error;
      connectionError = error;
      await delay(250);
    }
  }
  if (!connected) {
    throw new Error([
      'Temporary PostgreSQL cluster did not start on 127.0.0.1:' + port,
      launchError?.message, serverErrors.trim(), connectionError?.message
    ].filter(Boolean).join('\n'));
  }
  if (process.argv.includes('--hosted-sql')) {
    const { verifyHostedSql } = await import('./verify-hosted-sql.mjs');
    await psql('create database sirax_sim_recipe_acceptance;');
    psqlArgs[psqlArgs.length - 1] = 'sirax_sim_recipe_acceptance';
    await verifyHostedSql({ psql, repo, port });
  } else if (process.argv.includes('--integration')) {
    await psql('create database sirax_sim_recipe_acceptance;');
    psqlArgs[psqlArgs.length - 1] = 'sirax_sim_recipe_acceptance';
    const { verifyIntegration } = await import('./verify-integration.mjs');
    await verifyIntegration({ psql, repo, port });
  } else {
  await psql(`create role anon; create role authenticated; create role service_role;
    create schema auth; create table auth.users(id uuid primary key);`);
  for(const file of ['supabase/migrations/20261203000000_private_requests.sql','supabase/migrations/20261205195024_virtual_wallet.sql',
    'supabase/brvm-simulation/001_local_market.sql','supabase/brvm-simulation/002_virtual_orders.sql']) {
    await psql(await readFile(resolve(repo,file),'utf8'));
  }
  await psql(`insert into auth.users values ('${userA}'),('${userB}');
    select public.sirax_wallet_fund(id,'create',id,'100000') from auth.users;
    insert into sirax_brvm_simulation.clock values (1,'2026-12-07T09:00Z','{}','{}');
    insert into sirax_brvm_simulation.ticks values ('2026-12-07T09:00Z','2026-12-07',10000);
    insert into sirax_brvm_simulation.quotes values ('2026-12-07T09:00Z','SNTS',1000,5);`);

  const parsed = result => JSON.parse(result);
  const audit = () => psql(`select executions||':'||journal||':'||delta||':'||fees from
    (select count(*) as executions, sum(cash_delta) as delta, sum(fee) as fees from sirax_brvm_simulation.executions) e,
    (select count(*) as journal from sirax_private.virtual_wallet_operations where execution_id is not null) j;`);
  const slot = (time, price, liquidity, date = '2026-12-07') => `
    select at from sirax_brvm_simulation.clock where id=1 for update;
    insert into sirax_brvm_simulation.ticks values ('${date}T${time}Z','${date}',10000);
    insert into sirax_brvm_simulation.quotes values ('${date}T${time}Z','SNTS',${price},${liquidity});
    set local role sirax_sim_orders_worker;
    select sirax_brvm_simulation.settle_slot('${date}T${time}Z'); reset role;
    update sirax_brvm_simulation.clock set at='${date}T${time}Z';
  `;
  const [crossA,crossB] = (await contend(gateway(place(userA,1,'market',5)),gateway(place(userB,2,'market',5)))).map(parsed);
  assert.equal(crossA.status,'filled');
  assert.equal(crossB.terminal_reason,'no_liquidity');
  assert.equal(await psql("select sum(filled)||'/'||count(*) from sirax_brvm_simulation.orders;"),'5/2');
  assert.equal(await psql("select count(*) from sirax_brvm_simulation.executions;"),'1');
  assert.equal(await psql("select sum(balance) from sirax_private.virtual_wallets;"),'194990');
  assert.equal(await psql("select used||'/'||total from sirax_brvm_simulation.consumption;"),'5/5');
  console.log('Deux utilisateurs, même créneau : 5/5 titres consommés, 1 exécution, solde combiné 194990 XOF.');

  await psql('begin;'+slot('09:05',900,8)+'commit;');
  const [sameA,sameB] = (await contend(gateway(place(userA,3,'market',2)),gateway(place(userA,4,'market',2)))).map(parsed);
  assert.equal(sameA.status,'filled');
  assert.equal(sameB.status,'filled');
  assert.equal(await audit(),'3:3:-8618:18');
  assert.equal(await psql("select quantity||':'||remaining_cost from sirax_brvm_simulation.positions;"),'9:8618');
  console.log('Même portefeuille, deux achats au marché : 2 × 2 titres, 3 écritures au total, prix et commissions exacts.');

  const sameOrder = gateway(place(userA,5,'market',2));
  const [original,replayed] = (await contend(sameOrder,sameOrder)).map(parsed);
  assert.deepEqual(original,replayed);
  assert.equal(await audit(),'4:4:-10422:22');
  assert.equal(await psql("select used||'/'||total from sirax_brvm_simulation.consumption order by at desc limit 1;"),'6/8');
  console.log('Même clé envoyée simultanément : résultat identique, une seule exécution et un seul débit supplémentaire.');
  await assert.rejects(contend(gateway(place(userA,5,'market',2)),gateway(place(userA,5,'market',1))),/order_conflict/);
  assert.equal(await audit(),'4:4:-10422:22');
  console.log('Même clé avec un contenu différent : conflit, aucun mouvement supplémentaire.');

  const [first,second] = (await contend(gateway(place(userA,6,'limit',80,1000)),gateway(place(userA,7,'limit',80,1000)))).map(parsed);
  assert.equal(first.status,'pending');
  assert.equal(first.reserved_cash,80160);
  assert.equal(second.terminal_reason,'insufficient_cash');
  assert.equal(second.reserved_cash,0);
  console.log('Deux achats limités disputant les mêmes espèces : 80 160 XOF réservés une seule fois, second ordre refusé.');

  const pending = id(6);
  await contend(`select public.sirax_wallet_fund('${userA}','deposit','${id(10)}','1000');`,slot('09:10',1000,1));
  assert.equal(await psql("select sum(balance) from sirax_private.virtual_wallets;"),'189576');
  await contend(
    `select at from sirax_brvm_simulation.clock where id=1 for update;
      set local role sirax_sim_orders_worker; select sirax_brvm_simulation.settle_slot('2026-12-07T15:00Z'); reset role;
      update sirax_brvm_simulation.clock set at='2026-12-07T15:00Z';`,
    gateway(`select sirax_brvm_simulation.cancel_order('${userA}','${pending}');`));
  assert.equal(await psql(`select status||':'||filled||':'||reserved_cash from sirax_brvm_simulation.orders where id='${pending}';`),'partial:1:0');
  assert.equal(await audit(),'5:5:-11424:24');
  assert.equal(await psql("select quantity||':'||remaining_cost from sirax_brvm_simulation.positions;"),'12:11424');
  const readA = "begin;"+gateway(`select sirax_brvm_simulation.order_snapshot('${userA}',null);`)+"commit;";
  const output = parsed(await psql(readA));
  assert.deepEqual(output.positions,[{symbol:'SNTS',quantity:'12',available:'12',cost:'11424',pru:'952.00'}]);
  assert.equal(output.orders.flatMap(order=>order.executions).length,5);
  assert.equal(output.orders.flatMap(order=>order.executions).reduce((sum,execution)=>sum+Number(execution.fee),0),24);
  assert.equal(output.reserved,'0');
  assert.equal(output.balance,'89576');
  console.log('Apport et exécution concurrents, puis clôture et annulation concurrentes : 12 titres, PRU 952 XOF, 24 XOF de frais, aucun reliquat réservé.');

  await psql('begin;'+slot('09:00',1100,10,'2026-12-08')+'commit;');
  const sale = gateway(place(userA,11,'market',2,'null','sell'));
  const [sold,soldReplay] = (await contend(sale,sale)).map(parsed);
  assert.deepEqual(sold,soldReplay);
  assert.equal(await audit(),'6:6:-9229:29');
  const afterSale = parsed(await psql(readA));
  assert.equal(afterSale.balance,'91771');
  assert.deepEqual(afterSale.positions,[{symbol:'SNTS',quantity:'10',available:'10',cost:'9520',pru:'952.00'}]);
  assert.equal(afterSale.orders[0].executions[0].cash_delta,'2195');
  assert.equal(afterSale.orders[0].executions[0].cost_released,'1904');
  assert.equal(await psql("select count(*) from sirax_private.virtual_wallet_operations where kind='sell';"),'1');
  console.log('Vente rejouée simultanément : un seul crédit net de 2 195 XOF, 10 titres restants au PRU de 952 XOF.');

  assert.equal(await psql(`select count(*) from sirax_brvm_simulation.executions e join sirax_brvm_simulation.quotes q
    on q.at=e.at and q.symbol=e.symbol where e.price<>q.price;`),'0');
  assert.equal(await psql(`select count(*) from sirax_brvm_simulation.consumption c
    join sirax_brvm_simulation.quotes q on q.at=c.at and q.symbol=c.symbol
    where c.total<>q.liquidity or c.used>q.liquidity or c.used<>(select coalesce(sum(quantity),0)
      from sirax_brvm_simulation.executions e where e.at=c.at and e.symbol=c.symbol);`),'0');
  const other = parsed(await psql('begin;'+gateway(`select sirax_brvm_simulation.order_snapshot('${userB}',null);`)+'commit;'));
  assert.equal(other.balance,'100000');
  assert.deepEqual(other.positions,[]);
  assert.deepEqual(other.orders.map(order=>order.id),[id(2)]);
  console.log('Contrôles finaux : aucun dépassement, écart de cotation ou mouvement dans le second portefeuille.');
  if (process.argv.includes('--portfolio')) {
    const beforePhase3 = await psql("select jsonb_agg(to_jsonb(w) order by user_id,seq) from sirax_private.virtual_wallet_operations w;");
    await psql(`alter table auth.users add email_confirmed_at timestamptz, add deleted_at timestamptz,
      add is_anonymous boolean not null default false, add banned_until timestamptz;
      create table auth.sessions(id uuid primary key,user_id uuid,factor_id uuid,aal text,not_after timestamptz,created_at timestamptz default now());
      create table auth.mfa_factors(id uuid primary key,user_id uuid,status text,factor_type text);`);
    for (const file of ['supabase/migrations/20261207090000_brvm_admin.sql',
      'supabase/brvm-simulation/003_portfolio_valuations.sql','supabase/brvm-simulation/004_simulation_admin.sql']) {
      await psql(await readFile(resolve(repo,file),'utf8'));
    }
    assert.equal(await psql("select jsonb_agg(to_jsonb(w) order by user_id,seq) from sirax_private.virtual_wallet_operations w;"),beforePhase3);
    const userC = '10000000-0000-0000-0000-000000000003';
    const userD = '10000000-0000-0000-0000-000000000004';
    const admin = 'ab000000-0000-4000-8000-000000000001';
    const session = id(90);
    const aal1 = id(91);
    const fixtureFactor = id(92);
    await psql(`insert into sirax_brvm_simulation.engine_settings(id,volatility) values (1,100);
      insert into auth.users(id,email_confirmed_at) values ('${userC}',now()),('${userD}',now()),('${admin}',now());
      insert into auth.mfa_factors values ('${fixtureFactor}','${admin}','verified','totp');
      insert into auth.sessions(id,user_id,factor_id,aal) values ('${session}','${admin}','${fixtureFactor}','aal2'),
        ('${aal1}','${admin}','${fixtureFactor}','aal1'),('${id(93)}','${userD}',null,'aal2');
      insert into sirax_brvm_admin.memberships(user_id,role_code,state,version) values ('${admin}','super_admin','active',1);`);
    const fund = (who,action,n,amount) => gateway(`select sirax_brvm_simulation.fund_portfolio('${who}','${action}','${id(n)}','${amount}');`);
    const asGateway = sql => psql('begin;'+sql+' commit;');
    const report = async (who,period=0) => parsed(await asGateway(gateway(
      `select sirax_brvm_simulation.portfolio_report('${who}',${period},null);`)));
    const command = (who,sid,action,reason='Recette',minutes='null',volatility='null') =>
      `set local role sirax_brvm_admin_edge; select sirax_brvm_simulation.admin_engine(
        '${who}','${sid}','${action}','${reason}',${minutes},${volatility});`;
    const adminCall = (action,minutes,volatility) => asGateway(command(admin,session,action,'Recette',minutes,volatility));
    await asGateway(fund(userC,'create',30,100000));
    await asGateway(fund(userD,'create',31,100000));
    assert.equal((await report(userC)).returnPercent,null);
    await asGateway(gateway(place(userC,32,'market',2)));
    await asGateway(gateway(place(userC,33,'limit',2,1000)));
    const marked = await report(userC);
    assert.deepEqual([marked.initial,marked.cash,marked.reserved,marked.available,marked.securities,marked.total,marked.latent],
      ['100000','97795','2004','95791','2200','99995','-5']);

    await psql(`insert into sirax_brvm_simulation.ticks
      select at,'2026-12-08',10000,72 from generate_series('2026-12-08T09:05Z'::timestamptz,'2026-12-08T14:55Z','5 minutes') at;
      insert into sirax_brvm_simulation.quotes
      select at,'SNTS',1200,10 from sirax_brvm_simulation.ticks where session_date='2026-12-08' and at>'2026-12-08T09:00Z';`);
    await asGateway(fund(userD,'deposit',34,10000));
    const close = `select at from sirax_brvm_simulation.clock where id=1 for update;
      set local role sirax_sim_orders_worker; select sirax_brvm_simulation.settle_slot('2026-12-08T15:00Z');
      select sirax_brvm_simulation.capture_close('2026-12-08T15:00Z',5); reset role;
      update sirax_brvm_simulation.clock set at='2026-12-08T15:00Z';`;
    await contend(fund(userC,'deposit',35,10000),close);
    await asGateway(fund(userC,'deposit',35,10000));
    const contributed = await report(userC);
    assert.deepEqual([contributed.initial,contributed.deposits,contributed.reserved,contributed.total,contributed.returnPercent],
      ['100000','10000','0','110195','0.18']);
    assert.equal((await report(userD)).returnPercent,'0.00');
    assert.equal((await report(userC,5)).returnPercent,null);
    assert.equal(contributed.journal.filter(row=>row.kind==='deposit').length,1);
    console.log('Valorisation native : espèces réservées comptées une fois, apport concurrent avec la clôture, TWR 0,18 % et apport seul à 0,00 %.');

    await psql('begin;'+slot('09:00',1300,5,'2026-12-09')+'commit;');
    await asGateway(gateway(place(userC,36,'market',1,'null','sell')));
    const afterTrade = await report(userC);
    assert.equal(afterTrade.realized,'195');
    assert.equal(afterTrade.latent,'197');
    await psql("update sirax_brvm_simulation.clock set at='2026-12-09T09:05Z';");
    const missing = await report(userC);
    assert.deepEqual([missing.total,missing.securities,missing.latent,missing.realized],[null,null,null,'195']);
    console.log('Valorisation native : gain réalisé 195 XOF, gain latent 197 XOF avant le créneau manquant, puis valorisation indisponible.');

    await assert.rejects(asGateway(command(admin,aal1,'pause')),/PT403|ERROR/);
    await assert.rejects(asGateway(command(userD,id(93),'pause')),/PT403|ERROR/);
    await assert.rejects(psql(`set role authenticated; select sirax_brvm_simulation.portfolio_report('${userC}',0,null);`),/permission denied/);
    await assert.rejects(asGateway(command(admin,session,'configure','Recette',7,100)),/ERROR/);
    await adminCall('configure',10,175);
    await contend(command(admin,session,'pause'),fund(userC,'deposit',37,500));
    const stopped = parsed(await adminCall('read'));
    assert.equal(stopped.settings.paused,true);
    assert.equal(stopped.settings.next_minutes,10);
    assert.equal(stopped.settings.volatility,100);
    await assert.rejects(asGateway(gateway(place(userD,38,'market',1))),/engine_paused/);
    await psql(`create function auth.reject_admin_audit() returns trigger language plpgsql as
      $$begin raise exception 'audit_forced_failure'; end$$;
      create trigger reject_audit before insert on sirax_brvm_simulation.engine_events
      for each row execute function auth.reject_admin_audit();`);
    await assert.rejects(adminCall('resume'),/audit_forced_failure/);
    assert.equal(parsed(await adminCall('read')).settings.paused,true);
    await psql('drop trigger reject_audit on sirax_brvm_simulation.engine_events;');
    await adminCall('resume');
    await psql(`update sirax_brvm_admin.memberships set state='revoked' where user_id='${admin}';`);
    await assert.rejects(adminCall('read'),/PT403|ERROR/);
    console.log('Administration native : AAL1 et compte sans rôle refusés, pause concurrente, audit atomique et révocation immédiate vérifiés.');
  }
  }
} finally {
  if (server?.pid && server.exitCode === null && server.signalCode === null) {
    await run('pg_ctl',['-D',cluster,'stop','-m','fast','-w']).catch(()=>{server.kill();});
    if (server.exitCode === null && server.signalCode === null) await once(server,'exit');
  }
  if (resolve(scratch).startsWith(resolve(tmpdir())+sep)) await rm(scratch,{recursive:true,force:true});
}
