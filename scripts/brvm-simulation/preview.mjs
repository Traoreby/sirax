import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { gateway, installOrders, seedWallet } from './orders-local.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const src = new URL('./', import.meta.url);
const accelerated = process.argv.includes('--accelerated');
const ordersEnabled = process.argv.includes('--orders');
const port = Number(process.env.SIRAX_SIMULATION_PORT ?? 4192);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid local preview port.');
const volatilityBps = Number(process.env.SIRAX_SIMULATION_VOLATILITY_BPS ?? 100);
if (!Number.isInteger(volatilityBps) || volatilityBps < 1 || volatilityBps > 800) throw new Error('Invalid simulation volatility.');
const origin = 'http://127.0.0.1:' + port;
const runtime = process.env.SIRAX_SIMULATION_PGLITE ??
  resolve(repo, '.preview/brvm-postgres/node_modules/@electric-sql/pglite/dist/index.js');
const { PGlite } = await import(pathToFileURL(resolve(runtime)));
const workspace = resolve(repo, '.preview/brvm-simulation');
await mkdir(workspace, { recursive: true });
const storeBundle = resolve(workspace, 'store.mjs');
const client = await build({
  entryPoints: [fileURLToPath(new URL('client.tsx', src))], write: false, bundle: true, format: 'iife',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') }, target: 'es2022'
});
await build({
  entryPoints: [fileURLToPath(new URL('store.ts', src))], outfile: storeBundle,
  bundle: true, platform: 'node', format: 'esm'
});
const { simulationStore } = await import(pathToFileURL(storeBundle));
const db = new PGlite(resolve(workspace, (ordersEnabled ? 'orders-' : '') + (accelerated ? 'accelerated-' : 'normal-') + port));
await db.exec(await readFile(resolve(repo, 'supabase/brvm-simulation/001_local_market.sql'), 'utf8'));
if (ordersEnabled) await installOrders(db, repo);
const store = simulationStore(db, { seed:'sirax-pedagogy-v1', volatilityBps, limitBps:800 }, ordersEnabled);
await store.initialize(Date.now());

const styles = Buffer.concat([
  await readFile(resolve(repo, 'src/styles.css')),
  await readFile(new URL('style.css', src))
]);
const logo = await readFile(resolve(repo, 'src/assets/logo-compact.png'));
const sessions = new Map();
const routes = new Map([['/fr/marche-simule/', 'fr'], ['/en/simulated-market/', 'en']]);
let timer;
let stopped = false;
async function advance() {
  try {
    await store.advance(Date.now(), accelerated);
  } catch (error) {
    console.error('Simulation clock:', error.message);
  } finally {
    if (!stopped) timer = setTimeout(advance, accelerated ? 5000 : 1000);
  }
}
if (accelerated) timer = setTimeout(advance, 5000);
else await advance();

function send(response, code, type, body, headers = {}) {
  response.writeHead(code, {
    'Content-Type': type, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow',
    'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; form-action 'self'", ...headers
  }).end(body);
}

async function orderPayload(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk.toString();
    if (body.length > 4096) throw Object.assign(new Error('payload_too_large'), { code: '22023' });
  }
  try {
    const value = JSON.parse(body);
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch { /* Invalid JSON is handled below. */ }
  throw Object.assign(new Error('invalid_payload'), { code: '22023' });
}

const server = createServer(async (request, response) => {
  if (request.headers.host !== '127.0.0.1:' + port) return send(response, 403, 'text/plain', '');
  const address = new URL(request.url, origin);
  if (address.origin !== origin) return send(response, 403, 'text/plain', '');
  const path = address.pathname;
  const session = request.headers.cookie?.match(/(?:^|;\s*)sirax_simulation=([a-f0-9]{64})(?:;|$)/)?.[1];
  const user = sessions.get(session);
  try {
    if (request.method === 'POST' && path === '/session') {
      if (request.headers.origin !== origin) return send(response, 403, 'text/plain', '');
      const target = address.searchParams.get('lang') === 'en' ? '/en/simulated-market/' : '/fr/marche-simule/';
      const token = randomBytes(32).toString('hex');
      const testUser = randomUUID();
      if (ordersEnabled) await seedWallet(db, testUser);
      if (sessions.size === 128) sessions.delete(sessions.keys().next().value);
      sessions.set(token, testUser);
      return send(response, 303, 'text/plain', '', {
        Location: target, 'Set-Cookie': `sirax_simulation=${token}; Path=/; HttpOnly; SameSite=Strict`
      });
    }
    if (ordersEnabled && path === '/api/simulation/orders') {
      if (!user) return send(response, 401, 'application/json', '{"error":"test_session_required"}');
      if (request.method === 'GET') {
        const before = address.searchParams.get('before');
        if (before !== null && !/^\d{1,18}$/.test(before)) return send(response, 400, 'application/json', '{"error":"invalid_order"}');
        const snapshot = await gateway(db, 'select sirax_brvm_simulation.order_snapshot($1,$2) as result', [user, before]);
        return send(response, 200, 'application/json', JSON.stringify(snapshot));
      }
      if (request.method !== 'POST') return send(response, 405, 'text/plain', '');
      if (request.headers.origin !== origin) return send(response, 403, 'text/plain', '');
      if (request.headers['content-type'] !== 'application/json') return send(response, 415, 'text/plain', '');
      const order = await orderPayload(request);
      const validId = typeof order.id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(order.id);
      const integer = value => typeof value === 'string' && /^\d{1,10}$/.test(value) && Number(value) >= 1;
      if (!validId || (order.action !== 'cancel' && (order.action !== 'place'
        || !['buy','sell'].includes(order.side) || !['market','limit'].includes(order.kind)
        || typeof order.symbol !== 'string' || !integer(order.quantity) || (order.kind === 'limit' && !integer(order.limit))))) {
        return send(response, 400, 'application/json', '{"error":"invalid_order"}');
      }
      const result = order.action === 'cancel'
        ? await gateway(db,'select sirax_brvm_simulation.cancel_order($1,$2) as result',[user,order.id])
        : await gateway(db,'select sirax_brvm_simulation.place_order($1,$2,$3,$4,$5,$6,$7,$8) as result',
          [user,order.id,order.symbol,order.side,order.kind,order.quantity,order.kind === 'limit' ? order.limit : null,!accelerated]);
      delete result.user_id;
      return send(response, 200, 'application/json', JSON.stringify(result));
    }
    if (request.method !== 'GET') return send(response, 405, 'text/plain', '');
    if (path === '/client.js') return send(response, 200, 'text/javascript', client.outputFiles[0].contents);
    if (path === '/styles.css') return send(response, 200, 'text/css', styles);
    if (path === '/logo.png') return send(response, 200, 'image/png', logo);
    if (path === '/api/simulation') {
      if (!user) return send(response, 401, 'application/json', '{"error":"test_session_required"}');
      const symbol = address.searchParams.get('symbol') ?? undefined;
      return send(response, 200, 'application/json', JSON.stringify(await store.read(symbol)));
    }
    if (path === '/') return send(response, 302, 'text/plain', '', { Location: '/fr/marche-simule/' });
    const lang = routes.get(path);
    if (!lang) return send(response, 404, 'text/plain', '');
    const fr = lang === 'fr';
    const title = fr ? 'Marché simulé' : 'Simulated market';
    const clock = accelerated ? (fr ? 'Horloge accélérée · recette locale' : 'Accelerated clock · local testing')
      : (fr ? 'Horloge normale · recette locale' : 'Normal clock · local testing');
    const content = user ? `<div id="root"${ordersEnabled ? ` data-orders="true" data-order-scope="${user}"` : ''}></div><script src="/client.js" defer></script>`
      : `<main class="wallet-workspace sim-login">
        <h1>${title}</h1>
        <p class="sim-label">${fr ? 'MARCHÉ SIMULÉ — DONNÉES FICTIVES À DES FINS PÉDAGOGIQUES'
          : 'SIMULATED MARKET — FICTITIOUS DATA FOR EDUCATIONAL PURPOSES'}</p>
        <form action="/session?lang=${lang}" method="post"><button class="wallet-panel-cta" type="submit">
          ${fr ? 'Ouvrir une session de recette' : 'Open a test session'}</button></form>
      </main>`;
    return send(response, 200, 'text/html; charset=utf-8', `<!doctype html><html lang="${lang}"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <title>${title} | SIRAX</title><link rel="stylesheet" href="/styles.css"></head>
      <body><div class="sim-clock-notice">${clock}</div>${content}</body></html>`);
  } catch (error) {
    const expected = { PT404: [404,'order_not_found'], PT409: [409,'order_conflict'], '22023': [400,'invalid_order'] }[error.code];
    if (expected) return send(response, expected[0], 'application/json', JSON.stringify({ error:expected[1] }));
    console.error('Simulation preview:', error.message);
    return send(response, 503, 'application/json', '{"error":"simulation_unavailable"}');
  }
});
server.listen(port, '127.0.0.1', () => console.log('SIRAX · ' + origin));
function stop() {
  stopped = true;
  clearTimeout(timer);
  server.close(() => void db.close());
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
