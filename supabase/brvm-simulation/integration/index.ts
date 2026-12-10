import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { environment, handler, RequestError } from '../../functions/_shared/requests.ts';
import { simulationCommand } from './command.ts';
import { connectLocal } from './database.ts';
import { simulationStore } from './store.ts';

const authOrigin = new URL(environment('SUPABASE_URL'));
const siteOrigin = new URL(environment('SIRAX_LOCAL_SIMULATION_ORIGIN'));
for (const origin of [authOrigin, siteOrigin]) {
  if (origin.hostname !== '127.0.0.1' || origin.protocol !== 'http:' || origin.href !== origin.origin + '/') {
    throw new Error('Simulation API is restricted to loopback recipe origins.');
  }
}
const auth = createClient(authOrigin.origin, environment('SUPABASE_ANON_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
});
const db = connectLocal(environment('SIRAX_SIMULATION_DATABASE_URL'));
const reader = simulationStore(db.as('sirax_sim_market_reader', true), undefined, true, true, false, true);
const gateway = db.as('sirax_sim_orders_gateway');
const administration = db.as('sirax_brvm_admin_edge');
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const run = handler(simulationCommand({
  async identify(request) {
    const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) throw new RequestError(401, 'auth_required');
    const { data, error } = await auth.auth.getUser(token);
    if (error || !data.user || data.user.is_anonymous) throw new RequestError(401, 'auth_required');
    const { data: verified, error: claimsError } = await auth.auth.getClaims(token);
    const claims = verified?.claims;
    if (claimsError || !claims || claims.sub !== data.user.id || !uuid.test(claims.sub) ||
        typeof claims.session_id !== 'string' || !uuid.test(claims.session_id) || claims.aud !== 'authenticated' ||
        claims.iss !== authOrigin.origin + '/auth/v1' || claims.exp <= Date.now()/1000 ||
        (claims.aal !== 'aal1' && claims.aal !== 'aal2')) throw new RequestError(401, 'auth_required');
    if (claims.aal !== 'aal2' && data.user.factors?.some(factor => factor.status === 'verified')) {
      throw new RequestError(401, 'mfa_required');
    }
    return { user: data.user.id, session: claims.session_id, aal: claims.aal === 'aal2' ? 'aal2' : 'aal1' };
  },
  enforceWallClock: Deno.env.get('SIRAX_SIMULATION_ACCELERATED') !== '1',
  readMarket: symbol => reader.read(symbol),
  async wallet(statement, params) { return (await gateway.query<{result: unknown}>(statement, params)).rows[0].result; },
  async admin(statement, params) { return (await administration.query<{result: unknown}>(statement, params)).rows[0].result; }
}));
Deno.serve({ hostname: '127.0.0.1', port: Number(Deno.env.get('SIRAX_SIMULATION_API_PORT') ?? 54331) }, async request => {
  const origin = request.headers.get('origin');
  if (origin && origin !== siteOrigin.origin) return new Response(null, { status: 403, headers: { vary: 'Origin' } });
  const headers = new Headers(request.headers);
  headers.delete('origin');
  const result = await run(new Request(request, { headers }));
  if (!origin) return result;
  const responseHeaders = new Headers(result.headers);
  responseHeaders.set('access-control-allow-origin', siteOrigin.origin);
  responseHeaders.set('access-control-allow-methods', 'POST, OPTIONS');
  responseHeaders.set('access-control-allow-headers', 'authorization, apikey, content-type');
  return new Response(result.body, { status: result.status, headers: responseHeaders });
});
