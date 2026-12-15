import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { RequestError } from '../../functions/_shared/requests.ts';
import type { Database, SimulationTimings } from './store.ts';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function simulationIdentity(origin: string, key: string, gateway: Database) {
  const auth = createClient(origin, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {fetch: (input, init) => fetch(input, {...init,
      signal:AbortSignal.any([AbortSignal.timeout(4500), ...(init?.signal ? [init.signal] : [])])})}
  });
  return async (request: Request, timings?: SimulationTimings, marketRead = false) => {
    const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) throw new RequestError(401, 'auth_required');
    let start = performance.now();
    const userResult = marketRead ? undefined : await auth.auth.getUser(token);
    if (timings) timings.authUser = performance.now() - start;
    const user = userResult?.data.user;
    if (!marketRead && (userResult?.error || !user || user.is_anonymous)) throw new RequestError(401, 'auth_required');
    start = performance.now();
    const { data: verified, error: claimsError } = await auth.auth.getClaims(token);
    if (timings) timings.authClaims = performance.now() - start;
    const claims = verified?.claims;
    if (marketRead && claimsError && (claimsError.status === 0 || (claimsError.status ?? 0) >= 500)) {
      throw new RequestError(503, 'auth_unavailable');
    }
    if (claimsError || !claims || (user && claims.sub !== user.id) || !uuid.test(claims.sub) ||
        typeof claims.session_id !== 'string' || !uuid.test(claims.session_id) || claims.aud !== 'authenticated' ||
        claims.iss !== origin + '/auth/v1' || claims.exp <= Date.now()/1000 ||
        (claims.aal !== 'aal1' && claims.aal !== 'aal2')) throw new RequestError(401, 'auth_required');
    if (claims.aal === 'aal1' && user?.factors?.some(factor => factor.status === 'verified')) {
      throw new RequestError(401, 'mfa_required');
    }
    start = performance.now();
    const { rows } = await gateway.query<{ active: boolean }>(
      'select sirax_brvm_simulation.active_session($1,$2,$3) as active', [claims.sub, claims.session_id, claims.aal]);
    if (timings) timings.activeSession = performance.now() - start;
    if (!rows[0]?.active) throw new RequestError(401, 'auth_required');
    return { user: claims.sub, session: claims.session_id, aal: claims.aal as 'aal1' | 'aal2' };
  };
}
