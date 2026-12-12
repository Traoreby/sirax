import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, rmdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSecureContext, TLSSocket } from 'node:tls';
import { probeNetworkPermission } from './simulation-probe-network.mjs';

const server = createServer(socket => socket.end('probe-ok'));
server.listen(0, '127.0.0.1');
await once(server, 'listening');

try {
  const {port} = server.address();
  const network = await probeNetworkPermission('localhost', port);
  const program = `
    import { lookup } from 'node:dns/promises';
    import { connect } from 'node:net';
    await lookup('localhost');
    const socket = connect({host: 'localhost', port: ${port}});
    for await (const bytes of socket) Deno.stdout.writeSync(bytes);
  `;
  const stdout = await new Promise((resolve, reject) => {
    const child = execFile('deno', ['run', '--no-config', '--cached-only', '--no-prompt', network, '-'],
      {timeout: 5000}, (error, output) => error ? reject(error) : resolve(output));
    child.stdin.end(program);
  });
  assert.equal(stdout, 'probe-ok');
  console.log('Deno · résolution DNS et connexion TCP vérifiées sur la boucle locale.');
} finally {
  await new Promise(resolve => server.close(resolve));
}

const tlsFiles = await mkdtemp(join(tmpdir(), 'sirax-probe-tls-'));
const key = join(tlsFiles, 'key.pem');
const cert = join(tlsFiles, 'cert.pem');
try {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost', '-keyout', key, '-out', cert], {stdio: 'pipe'});
  const ca = await readFile(cert, 'utf8');
  const secureContext = createSecureContext({key: await readFile(key), cert: ca});
  let startupMessages = 0;
  const pgServer = createServer(socket => {
    socket.once('data', request => {
      if (request.length !== 8 || request.readUInt32BE(4) !== 80877103) return socket.destroy();
      socket.write('S');
      const tls = new TLSSocket(socket, {secureContext, isServer: true});
      tls.on('error', () => tls.destroy());
      tls.once('data', () => {
        startupMessages++;
        const error = Buffer.from('SFATAL\0C28P01\0MFixture ends at authentication\0\0');
        const header = Buffer.alloc(5);
        header.write('E');
        header.writeUInt32BE(4 + error.length, 1);
        tls.end(Buffer.concat([header, error]));
      });
    });
  });
  pgServer.listen(0, '127.0.0.1');
  await once(pgServer, 'listening');
  try {
    const {port} = pgServer.address();
    const network = await probeNetworkPermission('localhost', port);
    const module = new URL('../../supabase/brvm-simulation/integration/database.ts', import.meta.url);
    const input = `
      import postgres from 'npm:postgres@3.4.8';
      import { verifiedDatabaseTls } from ${JSON.stringify(module.href)};
      const cases = [
        { rejectUnauthorized: true, servername: 'localhost' },
        verifiedDatabaseTls('other.invalid', ${JSON.stringify(ca)}),
        verifiedDatabaseTls('localhost', ${JSON.stringify(ca)})
      ];
      for (const ssl of cases) {
        const sql = postgres('postgresql://fixture:fixture@localhost:${port}/postgres', {ssl, connect_timeout: 3});
        try { await sql\`select 1\`; } catch (error) { console.log(error.code); }
        finally { await sql.end(); }
      }
    `;
    const output = await new Promise((resolve, reject) => {
      const child = execFile('deno', ['run', '--node-modules-dir=none', '--frozen', '--cached-only', '--no-prompt', '--allow-env', network, '-'],
        {timeout: 15_000}, (error, stdout) => error ? reject(error) : resolve(stdout));
      child.stdin.end(input);
    });
    const [untrusted, wrongName, trusted] = output.trim().split(/\r?\n/);
    assert.match(untrusted, /^(?:DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN|UNABLE_TO_VERIFY_LEAF_SIGNATURE|UNABLE_TO_GET_ISSUER_CERT_LOCALLY)$/);
    assert.equal(wrongName, 'ERR_TLS_CERT_ALTNAME_INVALID');
    assert.equal(trusted, '28P01');
    assert.equal(startupMessages, 1);
    console.log(`PostgreSQL STARTTLS · chaîne inconnue ${untrusted}, nom incorrect ${wrongName}, certificat valide jusqu'à l'authentification.`);
  } finally {
    await new Promise(resolve => pgServer.close(resolve));
  }
} finally {
  await Promise.all([rm(key, {force: true}), rm(cert, {force: true})]);
  await rmdir(tlsFiles);
}
