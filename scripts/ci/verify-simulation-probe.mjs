import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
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
