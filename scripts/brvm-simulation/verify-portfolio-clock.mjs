import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { gateway, installOrders } from './orders-local.mjs';
import { adminGateway, installPortfolio, operator, seedPortfolio } from './portfolio-local.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const runtime=process.env.SIRAX_SIMULATION_PGLITE??
  resolve(root,'.preview/brvm-postgres/node_modules/@electric-sql/pglite/dist/index.js');
const {PGlite}=await import(pathToFileURL(resolve(runtime)));
const db=new PGlite();
const date=text=>Date.parse(text);
const monday='2026-12-07T09:00:00Z';
try {
  await db.exec(await readFile(resolve(root,'supabase/brvm-simulation/001_local_market.sql'),'utf8'));
  await installOrders(db,root);
  await installPortfolio(db,root,100);
  const {outputFiles}=await build({entryPoints:[resolve(root,'scripts/brvm-simulation/store.ts')],write:false,bundle:true,format:'esm',platform:'node'});
  const {simulationStore}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
  const store=simulationStore(db,undefined,true,true);
  await store.initialize(date(monday));
  const client='c1000000-0000-4000-8000-000000000001';
  const session='c1000000-0000-4000-8000-000000000002';
  await seedPortfolio(db,client);
  await db.query(`insert into auth.sessions(id,user_id,factor_id,aal)
    select $1,$2,id,'aal2' from auth.mfa_factors where user_id=$2`,[session,operator]);
  const admin=(action,mins=null,vol=null)=>adminGateway(db,session,action,'Fixture locale',mins,vol);
  await admin('configure',10,160);
  await store.advance(date(monday),true);
  assert.equal((await admin('read')).minutes,10);
  assert.equal((await admin('read')).settings.volatility,160);
  const first=await store.read();
  assert.equal(first.now,'2026-12-07T09:00:00.000Z');
  await admin('pause');
  await store.advance(date('2026-12-07T09:24:00Z'),false);
  assert.equal((await store.read()).now,first.now);
  await admin('resume');
  await store.advance(date('2026-12-07T09:24:00Z'),false);
  assert.equal((await store.read()).now,'2026-12-07T09:20:00.000Z');
  const ticks=(await db.query(`select count(*)::integer n,min(expected_slots) expected from sirax_brvm_simulation.ticks
    where session_date='2026-12-07'`)).rows[0];
  assert.deepEqual(ticks,{n:2,expected:36});
  for(let i=0;i<2;i++) await store.advance(date('2026-12-07T15:00:00Z'),false);
  const report=await gateway(db,'select sirax_brvm_simulation.portfolio_report($1,0,null) as result',[client]);
  assert.equal(report.returnPercent,null);
  assert.equal(report.points.at(-1).kind,'close');
  assert.equal(report.points.at(-1).complete_session,false);
  assert.equal(report.points.at(-1).total,'100000');
  console.log('Horloge Phase 3 : cadence appliquée à l’ouverture, pause et reprise sans remplir les créneaux manquants, TWR indisponible.');
}finally{await db.close();}
