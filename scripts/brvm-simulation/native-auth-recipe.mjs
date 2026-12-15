import assert from 'node:assert/strict';
import { createHmac, generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { setTimeout as sleep } from 'node:timers/promises';

function totp(secret, time = Date.now()) {
  let bits = 0, pending = 0;
  const key = [];
  for (const character of secret.replace(/=+$/,'').toUpperCase()) {
    const value = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(character);
    assert.ok(value >= 0, 'Code secret TOTP invalide');
    pending = (pending << 5) | value;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      key.push((pending >>> bits) & 255);
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(time / 30000)));
  const hash = createHmac('sha1', Buffer.from(key)).update(counter).digest();
  const offset = hash.at(-1) & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6,'0');
}

function requireData(result, label) {
  assert.ok(!result.error, label + ' · ' + (result.error?.code ?? result.error?.status ?? 'Auth'));
  return result.data;
}

export async function setUpNativeAuth({ listen, newServer, launch, psql, dbPort, origin }) {
  const portProbe = newServer();
  const upstream = await listen(portProbe);
  await new Promise(done => portProbe.close(done));
  await psql(`create schema auth; create schema extensions;
    create extension if not exists pgcrypto with schema extensions;
    create extension if not exists "uuid-ossp" with schema extensions;
    create role sirax_recipe_auth login noinherit;
    alter schema auth owner to sirax_recipe_auth;
    grant usage on schema extensions to sirax_recipe_auth;
    grant create on database sirax_sim_recipe_acceptance to sirax_recipe_auth;`);
  const dbUrl = 'postgres://sirax_recipe_auth@127.0.0.1:'+dbPort+'/sirax_sim_recipe_acceptance?sslmode=disable&search_path=auth';
  const signingKey = process.env.SIRAX_RECIPE_ES256 === '1'
    ? {...generateKeyPairSync('ec',{namedCurve:'P-256'}).privateKey.export({format:'jwk'}),
      alg:'ES256', kid:randomUUID(), use:'sig', key_ops:['sign']}
    : undefined;
  const authProcess = launch(processEnv('SIRAX_AUTH_BIN'), [], {
    GOTRUE_API_HOST:'127.0.0.1', PORT:new URL(upstream).port,
    API_EXTERNAL_URL:origin+'/auth/v1', GOTRUE_SITE_URL:origin,
    GOTRUE_DB_DRIVER:'postgres', GOTRUE_DB_NAMESPACE:'auth',
    DATABASE_URL:dbUrl, GOTRUE_DATABASE_URL:dbUrl,
    GOTRUE_JWT_SECRET:randomBytes(56).toString('hex'), GOTRUE_JWT_ISSUER:origin+'/auth/v1',
    ...(signingKey ? {GOTRUE_JWT_KEYS:JSON.stringify([signingKey])} : {}),
    GOTRUE_JWT_AUD:'authenticated', GOTRUE_JWT_DEFAULT_GROUP_NAME:'authenticated', GOTRUE_JWT_EXP:'900',
    GOTRUE_EXTERNAL_EMAIL_ENABLED:'true', GOTRUE_MAILER_AUTOCONFIRM:'true', GOTRUE_DISABLE_SIGNUP:'false',
    GOTRUE_MFA_TOTP_ENROLL_ENABLED:'true', GOTRUE_MFA_TOTP_VERIFY_ENABLED:'true',
    GOTRUE_LOG_LEVEL:'error'
  }, true);
  for (let tries=0; tries<160; tries++) {
    if (authProcess.process.exitCode !== null) throw Error('Démarrage de Supabase Auth en échec · '+authProcess.log);
    try {
      const health = await fetch(upstream+'/health');
      if (health.ok) {
        const details = await health.json();
        console.log('Service Supabase Auth natif disponible · '+(details.version || 'version épinglée par le binaire'));
        return upstream;
      }
    } catch { /* The Auth service is starting. */ }
    await sleep(250);
  }
  throw Error('Supabase Auth indisponible après démarrage · '+process.log);
}

function processEnv(name) {
  const value = process.env[name];
  assert.ok(value, name+' manquant');
  return value;
}

export async function createNativeAuthAccounts({ origin, fixturePassword, accounts, psql }) {
  const [ordinary, second, admin] = accounts;
  const clients = new Map(accounts.map(account => [account,createClient(origin,'sb_publishable_loopback_fixture',{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
  })]));
  for (const entry of accounts) {
    const client = clients.get(entry);
    const credentials = {email:entry.email,password:fixturePassword};
    const registration = requireData(await client.auth.signUp(credentials),'Inscription Supabase');
    assert.ok(registration.session?.access_token && registration.user?.email_confirmed_at);
    const login = requireData(await client.auth.signInWithPassword(credentials),'Connexion Supabase');
    assert.equal(login.user.id,registration.user.id);
    entry.id = login.user.id;
    entry.auth = login.session;
  }

  const client = clients.get(ordinary);
  assert.ok((await client.auth.signInWithPassword({email:ordinary.email,password:fixturePassword+'wrong'})).error);
  const previous = ordinary.auth;
  const refreshed = requireData(await client.auth.refreshSession(previous),'Renouvellement du JWT');
  assert.ok(refreshed.session?.access_token && refreshed.session.refresh_token!==previous.refresh_token);
  assert.equal(refreshed.user.id,ordinary.id);
  ordinary.auth = refreshed.session;
  const confirmed = requireData(await client.auth.getUser(ordinary.auth.access_token),'Compte du JWT renouvelé');
  assert.equal(confirmed.user.id,ordinary.id);
  assert.notEqual(ordinary.id,second.id);

  const adminAuth = clients.get(admin);
  const enrolled = requireData(await adminAuth.auth.mfa.enroll({ factorType:'totp', friendlyName:'SIRAX recette' }),'Enrôlement TOTP');
  assert.ok(enrolled.totp.secret && enrolled.totp.qr_code);
  const challenge = requireData(await adminAuth.auth.mfa.challenge({factorId:enrolled.id}),'Challenge TOTP');
  const enrolledAt = Date.now();
  const currentCode = totp(enrolled.totp.secret,enrolledAt);
  const wrongCode = String((Number(currentCode)+1)%1000000).padStart(6,'0');
  const rejected = await adminAuth.auth.mfa.verify({factorId:enrolled.id,challengeId:challenge.id,code:wrongCode});
  assert.ok(rejected.error,'Le code TOTP incorrect doit être refusé');
  const verifyChallenge = requireData(await adminAuth.auth.mfa.challenge({factorId:enrolled.id}),'Challenge TOTP de vérification');
  const codeAt = Date.now();
  requireData(await adminAuth.auth.mfa.verify({
    factorId:enrolled.id,challengeId:verifyChallenge.id,code:totp(enrolled.totp.secret,codeAt)
  }),'Validation du TOTP');
  admin.auth = requireData(await adminAuth.auth.getSession(),'Session AAL2').session;
  const { claims } = requireData(await adminAuth.auth.getClaims(admin.auth.access_token),'Claims AAL2 Supabase');
  assert.equal(claims.aal,'aal2');
  assert.match(claims.session_id,/^[0-9a-f-]{36}$/);
  assert.equal(await psql(`select sirax_brvm_admin.valid_session('${admin.id}','${claims.session_id}');`),'t');
  await psql(`select sirax_brvm_admin.operate_membership('initialize','${admin.id}','${claims.session_id}','recette-auth-native','Recette AAL2 locale');`);
  assert.equal(await psql(`select count(*) from sirax_brvm_admin.audit_events where action='initialize';`),'1');
  for (const actor of accounts.slice(3)) {
    const client = clients.get(actor);
    const enrolled = requireData(await client.auth.mfa.enroll({factorType:'totp'}),'Enrôlement TOTP catalogue');
    requireData(await client.auth.mfa.challengeAndVerify({factorId:enrolled.id,code:totp(enrolled.totp.secret)}),'TOTP catalogue');
    actor.auth = requireData(await client.auth.getSession(),'Session catalogue').session;
    const { claims } = requireData(await client.auth.getClaims(actor.auth.access_token),'Identité catalogue');
    assert.equal(claims.aal,'aal2');
    assert.equal(await psql(`select sirax_brvm_admin.valid_session('${actor.id}','${claims.session_id}');`),'t');
  }
  const loginAgain = requireData(await adminAuth.auth.signInWithPassword({email:admin.email,password:fixturePassword}),'Reconnexion opérateur AAL1');
  const fresh = requireData(await adminAuth.auth.mfa.getAuthenticatorAssuranceLevel(),'Niveau avant MFA');
  assert.equal(fresh.currentLevel,'aal1');
  assert.equal(fresh.nextLevel,'aal2');
  console.log('Auth natif : '+accounts.length+' inscriptions, connexion, rotation de session, vérification TOTP et bootstrap AAL2 journalisé.');
  return {
    aal1:loginAgain.session,
    async revokeAdmin() {
      const result = await adminAuth.auth.admin.signOut(admin.auth.access_token, 'local');
      assert.ok(!result.error, 'Révocation de la session opérateur · ' + (result.error?.code ?? 'Auth'));
    },
    async browserCode() {
      const now = Date.now();
      const next = (Math.floor(codeAt/30000)+1)*30000+500;
      if (next > now) await sleep(next-now);
      return totp(enrolled.totp.secret);
    }
  };
}
