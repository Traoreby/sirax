import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { RequestError } from '../../functions/_shared/requests.ts';
import type { Database } from './store.ts';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function simulationIdentity(origin: string, key: string, gateway: Database) {
  const auth = createClient(origin, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });
  return async (request: Request) => {
    const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) throw new RequestError(401, 'auth_required');
    const { data, error } = await auth.auth.getUser(token);
    if (error || !data.user || data.user.is_anonymous) throw new RequestError(401, 'auth_required');
    const { data: verified, error: claimsError } = await auth.auth.getClaims(token);
    const claims = verified?.claims;
    if (claimsError || !claims || claims.sub !== data.user.id || !uuid.test(claims.sub) ||
        typeof claims.session_id !== 'string' || !uuid.test(claims.session_id) || claims.aud !== 'authenticated' ||
        claims.iss !== origin + '/auth/v1' || claims.exp <= Date.now()/1000 ||
        (claims.aal !== 'aal1' && claims.aal !== 'aal2')) throw new RequestError(401, 'auth_required');
    if (claims.aal === 'aal1' && data.user.factors?.some(factor => factor.status === 'verified')) {
      throw new RequestError(401, 'mfa_required');
    }
    const { rows } = await gateway.query<{ active: boolean }>(
      'select sirax_brvm_simulation.active_session($1,$2,$3) as active', [claims.sub, claims.session_id, claims.aal]);
    if (!rows[0]?.active) throw new RequestError(401, 'auth_required');
    return { user: data.user.id, session: claims.session_id, aal: claims.aal as 'aal1' | 'aal2' };
  };
}
