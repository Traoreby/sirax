import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

export class RequestError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}

const productionOrigin = 'https://sirax-psi.vercel.app';
const origins = new Set([productionOrigin, ...(Deno.env.get('SIRAX_PUBLIC_ORIGINS') ?? '').split(',').map(value => value.trim()).filter(Boolean)]);
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const allowedHeaders = 'authorization, apikey, content-type, x-client-info';

export function environment(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new RequestError(503, 'not_configured');
  return value;
}

export function database() {
  return createClient(environment('SUPABASE_URL'), environment('SUPABASE_SERVICE_ROLE_KEY'), options);
}

export async function authenticatedUser(request: Request): Promise<string> {
  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) throw new RequestError(401, 'auth_required');
  const client = createClient(environment('SUPABASE_URL'), environment('SUPABASE_ANON_KEY'), options);
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user || data.user.is_anonymous) throw new RequestError(401, 'auth_required');
  if (data.user.factors?.some(factor => factor.factor_type === 'totp' && factor.status === 'verified')) {
    const claims = await client.auth.getClaims(token);
    if (claims.error || claims.data?.claims.sub !== data.user.id || claims.data.claims.aal !== 'aal2') {
      throw new RequestError(401, 'mfa_required');
    }
  }
  return data.user.id;
}

export function handler(run: (request: Request) => Promise<{ body: unknown; status?: number }>, browser = true) {
  return async (request: Request): Promise<Response> => {
    const origin = request.headers.get('origin');
    const headers = new Headers({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', vary: 'Origin' });
    if (browser && origin && origins.has(origin)) {
      headers.set('access-control-allow-origin', origin);
      headers.set('access-control-allow-headers', allowedHeaders);
      headers.set('access-control-allow-methods', 'POST, OPTIONS');
    }
    const respond = (body: unknown, status: number) => new Response(JSON.stringify(body), { status, headers });
    try {
      if (origin && (!browser || !origins.has(origin))) throw new RequestError(403, 'forbidden_origin');
      if (browser && request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
      if (request.method !== 'POST') throw new RequestError(405, 'method_not_allowed');
      const { body, status = 200 } = await run(request);
      return respond(body, status);
    } catch (error) {
      if (error instanceof RequestError) return respond({ error: error.code }, error.status);
      console.error('SIRAX request failed unexpectedly');
      return respond({ error: 'service_error' }, 500);
    }
  };
}

export async function input(request: Request): Promise<Record<string, unknown>> {
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    throw new RequestError(415, 'invalid_request');
  }
  const stream = request.body?.getReader();
  if (!stream) throw new RequestError(400, 'invalid_request');
  const decoder = new TextDecoder();
  let size = 0, body = '';
  for (;;) {
    const chunk = await stream.read();
    if (chunk.done) break;
    size += chunk.value.length;
    if (size > 16_384) {
      await stream.cancel();
      throw new RequestError(413, 'invalid_request');
    }
    body += decoder.decode(chunk.value, { stream: true });
  }
  try {
    const data = JSON.parse(body + decoder.decode());
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch {
    throw new RequestError(400, 'invalid_request');
  }
}

export function text(value: unknown, limit: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > limit || value.includes('\0')) {
    throw new RequestError(400, 'invalid_request');
  }
  return value.trim();
}

export function requestId(value: unknown): string {
  const id = text(value, 36);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new RequestError(400, 'invalid_request');
  }
  return id;
}

export function locale(value: unknown): 'fr' | 'en' {
  if (value !== 'fr' && value !== 'en') throw new RequestError(400, 'invalid_request');
  return value;
}

export function databaseError(code: string): never {
  if (code === 'PT429') throw new RequestError(429, 'rate_limited');
  if (code === '23505') throw new RequestError(409, 'request_conflict');
  if (/^(22023|23502|23514)$/.test(code)) throw new RequestError(400, 'invalid_request');
  console.error('SIRAX database error', code);
  throw new RequestError(503, 'service_error');
}
