import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { gateway } from './orders-local.mjs';

export const operator = 'ab000000-0000-4000-8000-000000000001';
const factor = 'ab000000-0000-4000-8000-000000000002';

export async function installPortfolio(db,root,volatility) {
  if (!(await db.query("select to_regclass('sirax_brvm_simulation.engine_settings') as installed")).rows[0].installed) {
    await db.exec(`
      alter table auth.users add column if not exists email_confirmed_at timestamptz;
      alter table auth.users add column if not exists deleted_at timestamptz;
      alter table auth.users add column if not exists is_anonymous boolean not null default false;
      alter table auth.users add column if not exists banned_until timestamptz;
      create table if not exists auth.sessions(id uuid primary key,user_id uuid not null, factor_id uuid,
        aal text, not_after timestamptz, created_at timestamptz not null default clock_timestamp());
      create table if not exists auth.mfa_factors(id uuid primary key,user_id uuid not null,status text,factor_type text);
    `);
    for(const file of ['supabase/migrations/20261207090000_brvm_admin.sql','supabase/brvm-simulation/003_portfolio_valuations.sql',
      'supabase/brvm-simulation/004_simulation_admin.sql']) {
      await db.exec(await readFile(resolve(root,file),'utf8'));
    }
  }
  await db.query('insert into sirax_brvm_simulation.engine_settings(id,volatility) values (1,$1) on conflict do nothing',[volatility]);
  await db.query('insert into auth.users(id,email_confirmed_at) values ($1,clock_timestamp()) on conflict do nothing',[operator]);
  await db.query("insert into auth.mfa_factors values ($1,$2,'verified','totp') on conflict do nothing",[factor,operator]);
  await db.query("insert into sirax_brvm_admin.memberships(user_id,role_code,state,version) values ($1,'super_admin','active',1) on conflict do nothing",[operator]);
}

export async function seedPortfolio(db,user) {
  await db.query('insert into auth.users(id,email_confirmed_at) values ($1,clock_timestamp())',[user]);
  return gateway(db,"select sirax_brvm_simulation.fund_portfolio($1,'create',$1,'100000') as result",[user]);
}

export async function adminGateway(db,session,action,reason,minutes,volatility) {
  return db.transaction(async tx => {
    await tx.exec('set local role sirax_brvm_admin_edge');
    return (await tx.query('select sirax_brvm_simulation.admin_engine($1,$2,$3,$4,$5,$6) as result',
      [operator,session,action,reason,minutes,volatility])).rows[0].result;
  });
}

const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(secret) {
  let bits=0, value=0, output='';
  for (const byte of secret) {
    value=(value<<8)|byte; bits+=8;
    while(bits>=5) { bits-=5; output+=alphabet[(value>>>bits)&31]; }
  }
  return bits ? output+alphabet[(value<<(5-bits))&31] : output;
}

export function totp(secret,time) {
  const counter=Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(time));
  const hash=createHmac('sha1',secret).update(counter).digest();
  return String((hash.readUInt32BE(hash.at(-1)&15)&0x7fffffff)%1000000).padStart(6,'0');
}

export async function localOperator(db,file) {
  const password=randomBytes(24).toString('base64url');
  const secret=randomBytes(20);
  const same=(a,b)=>typeof a==='string' && Buffer.byteLength(a)===Buffer.byteLength(b)
    && timingSafeEqual(Buffer.from(a),Buffer.from(b));
  await writeFile(file,JSON.stringify({ password,totpSecret:base32(secret),encoding:'base32',algorithm:'SHA1',digits:6,period:30 }),{mode:0o600});
  let attempts=[];
  let lastAccepted=-1;
  return async (candidate,code)=>{
    const now=Date.now();
    attempts=attempts.filter(t=>now-t<60000);
    if(attempts.length>=8) return null;
    attempts.push(now);
    if (!same(candidate,password)) return null;
    const interval=Math.floor(now/30000);
    const accepted=[interval,interval-1,interval+1].find(i=>i>lastAccepted && same(code,totp(secret,i)));
    if(accepted===undefined) return null;
    lastAccepted=accepted;
    const session=randomUUID();
    await db.query("insert into auth.sessions(id,user_id,factor_id,aal,not_after) values ($1,$2,$3,'aal2',clock_timestamp()+interval '30 minutes')",
      [session,operator,factor]);
    return session;
  };
}
