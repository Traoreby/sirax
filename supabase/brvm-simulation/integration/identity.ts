import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { RequestError } from '../../functions/_shared/requests.ts';
import type { Database, SimulationTimings } from './store.ts';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type SimulationIdentityMode = 'full' | 'market' | 'protected-read';

export function simulationIdentity(origin: string, key: string, gateway: Database) {
  const auth = createClient(origin, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {fetch: (input, init) => fetch(input, {...init,
      signal:AbortSignal.any([AbortSignal.timeout(4500), ...(init?.signal ? [init.signal] : [])])})}
  });
  return async (request: Request, timings?: SimulationTimings, mode: SimulationIdentityMode = 'full') => {
    const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) throw new RequestError(401, 'auth_required');
    const userStarted = performance.now();
    const userCheck = mode === 'full' ? auth.auth.getUser(token).finally(() => {
      if (timings) timings.authUser = performance.now() - userStarted;
    }) : Promise.resolve(undefined);
    if (timings && mode !== 'full') timings.authUser = 0;
    const claimsStarted = performance.now();
    const claimsCheck = auth.auth.getClaims(token).finally(() => {
      if (timings) timings.authClaims = performance.now() - claimsStarted;
    });
    // Both independent checks use the same explicit token. Neither can authorize a mutation alone.
    const [userResult, claimsResult] = await Promise.all([userCheck, claimsCheck]);
    if (timings && mode === 'full') timings.authParallel = performance.now() - userStarted;
    const user = userResult?.data.user;
    if (mode === 'full' && (userResult?.error || !user || user.is_anonymous)) throw new RequestError(401, 'auth_required');
    const { data: verified, error: claimsError } = claimsResult;
    const claims = verified?.claims;
    if (mode !== 'full' && claimsError && (claimsError.status === 0 || (claimsError.status ?? 0) >= 500)) {
      throw new RequestError(503, 'auth_unavailable');
    }
    if (claimsError || !claims || (user && claims.sub !== user.id) || !uuid.test(claims.sub) ||
        typeof claims.session_id !== 'string' || !uuid.test(claims.session_id) || claims.aud !== 'authenticated' ||
        claims.iss !== origin + '/auth/v1' || claims.exp <= Date.now()/1000 ||
        (claims.aal !== 'aal1' && claims.aal !== 'aal2')) throw new RequestError(401, 'auth_required');
    if (claims.aal === 'aal1' && user?.factors?.some(factor => factor.status === 'verified')) {
      throw new RequestError(401, 'mfa_required');
    }
    const identity = { user: claims.sub, session: claims.session_id, aal: claims.aal as 'aal1' | 'aal2' };
    // Personal reads check the live session in the same SQL statement as the data lookup.
    if (mode === 'protected-read') return identity;
    const start = performance.now();
    const { rows } = await gateway.query<{ active: boolean }>(
      'select sirax_brvm_simulation.active_session($1,$2,$3) as active', [claims.sub, claims.session_id, claims.aal]);
    if (timings) timings.activeSession = performance.now() - start;
    if (!rows[0]?.active) throw new RequestError(401, 'auth_required');
    return identity;
  };
}
