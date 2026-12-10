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
const psql = sql => run('psql',['-X','-q','-A','-t','-w','-v','ON_ERROR_STOP=1',
  '-h','127.0.0.1','-p',String(port),'-U','postgres','-d','postgres'],sql);
const userA = '10000000-0000-0000-0000-000000000001';
const userB = '10000000-0000-0000-0000-000000000002';
const id = n=>'20000000-0000-0000-0000-'+String(n).padStart(12,'0');
const place = (user,n,kind,quantity,limit = 'null',side = 'buy') =>
  `select sirax_brvm_simulation.place_order('${user}','${id(n)}','SNTS','${side}','${kind}',${quantity},${limit},false);`;
const gateways = sql => `begin; set local role sirax_sim_orders_gateway; ${sql} commit;`;
let server;
try {
  await run('initdb',['--pgdata',cluster,'--auth=trust','--username=postgres','--encoding=UTF8','--no-locale']);
  server = spawn(executable('postgres'),['-D',cluster,'-h','127.0.0.1','-p',String(port)],{windowsHide:true,stdio:'ignore'});
  const delay = ms=>new Promise(done=>setTimeout(done,ms));
  let connected = false;
  for(let i=0;i<40;i++) {
    try {
      const target = await psql('show data_directory;');
      assert.equal(resolve(target),resolve(cluster));
      connected = true;
      break;
    } catch (error) {
      if (error.code === 'ERR_ASSERTION') throw error;
      await delay(250);
    }
  }
  assert.ok(connected, 'Temporary PostgreSQL cluster did not start');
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

  await Promise.all([psql(gateways(place(userA,1,'market',5))), psql(gateways(place(userB,2,'market',5)))]);
  assert.equal(await psql("select sum(filled)||'/'||count(*) from sirax_brvm_simulation.orders;"),'5/2');
  assert.equal(await psql("select count(*) from sirax_brvm_simulation.executions;"),'1');
  assert.equal(await psql("select sum(balance) from sirax_private.virtual_wallets;"),'194990');

  // The two reserves contend for the same balance and either one may win.
  const [first,second] = await Promise.all([
    psql(gateways(place(userA,3,'limit',80,1000))),
    psql(gateways(place(userA,4,'limit',80,1000)))
  ]);
  assert.deepEqual([JSON.parse(first).status,JSON.parse(second).status].sort(),['pending','rejected']);
  const pending = JSON.parse(first).status === 'pending' ? id(3) : id(4);
  await Promise.all([
    psql(`select public.sirax_wallet_fund('${userA}','deposit','${id(10)}','1000');`),
    psql(`begin;
      select at from sirax_brvm_simulation.clock where id=1 for update;
      insert into sirax_brvm_simulation.ticks values ('2026-12-07T09:05Z','2026-12-07',10000);
      insert into sirax_brvm_simulation.quotes values ('2026-12-07T09:05Z','SNTS',1000,1);
      set local role sirax_sim_orders_worker;
      select sirax_brvm_simulation.settle_slot('2026-12-07T09:05Z'); reset role;
      update sirax_brvm_simulation.clock set at='2026-12-07T09:05Z'; commit;`)
  ]);
  assert.equal(await psql("select sum(balance) from sirax_private.virtual_wallets;"),'194988');
  await Promise.all([
    psql(gateways(`select sirax_brvm_simulation.cancel_order('${userA}','${pending}');`)),
    psql(`begin; select at from sirax_brvm_simulation.clock where id=1 for update;
      set local role sirax_sim_orders_worker; select sirax_brvm_simulation.settle_slot('2026-12-07T15:00Z'); reset role;
      update sirax_brvm_simulation.clock set at='2026-12-07T15:00Z'; commit;`)
  ]);
  assert.equal(await psql(`select status||':'||filled||':'||reserved_cash from sirax_brvm_simulation.orders where id='${pending}';`),'partial:1:0');
  assert.equal(await psql("select count(*) from sirax_private.virtual_wallet_operations where kind='buy';"),'2');
  console.log('PostgreSQL natif : liquidité concurrente, réservations, apport pendant exécution, annulation et clôture vérifiés.');
} finally {
  if (server?.exitCode === null) {
    await run('pg_ctl',['-D',cluster,'stop','-m','fast','-w']).catch(()=>{server.kill();});
    if (server.exitCode === null) await once(server,'exit');
  }
  if (resolve(scratch).startsWith(resolve(tmpdir())+sep)) await rm(scratch,{recursive:true,force:true});
}
