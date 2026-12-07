import { authenticatedUser, handler, input } from '../functions/_shared/requests.ts';

function equal(actual: unknown, expected: unknown) {
  if (actual !== expected) throw new Error('Expected ' + expected + ', received ' + actual);
}

Deno.test('public gateway allows the published frontend and rejects unknown origins', async () => {
  const endpoint = handler(async () => ({ body: {} }));
  for (const [origin, expected] of [['https://sirax-psi.vercel.app', 204], ['https://example.invalid', 403]] as const) {
    const response = await endpoint(new Request('http://localhost', { method: 'OPTIONS', headers: { origin } }));
    equal(response.status, expected);
    equal(response.headers.get('access-control-allow-origin'), expected === 204 ? origin : null);
  }
});

Deno.test('transfer handler rejects unauthenticated requests before contacting Supabase', async () => {
  const endpoint = handler(async request => ({ body: { user: await authenticatedUser(request) } }));
  const response = await endpoint(new Request('http://localhost', { method: 'POST' }));
  equal(response.status, 401);
  equal((await response.json()).error, 'auth_required');
});

Deno.test('authenticated endpoints require AAL2 only when Auth reports a verified TOTP factor', async () => {
  const userId = 'f5121604-f4e5-45fe-9e62-c364391ab9bc';
  const jwt = (aal: string) => {
    const encode = (part: object) => btoa(JSON.stringify(part)).replaceAll('=', '').replaceAll('+', '-').replaceAll('/', '_');
    return encode({ alg: 'HS256', typ: 'JWT' }) + '.' +
      encode({ sub: userId, aal, exp: Math.floor(Date.now() / 1000) + 600 }) + '.dGVzdA';
  };
  const aal1 = jwt('aal1');
  const aal2 = jwt('aal2');
  const originalFetch = globalThis.fetch;
  const name = 'SUPABASE_URL';
  const key = 'SUPABASE_ANON_KEY';
  const originalUrl = Deno.env.get(name);
  const originalKey = Deno.env.get(key);
  const fixtureUrl = 'https://auth-fixture.invalid';
  let status = 'unverified';
  try {
    Deno.env.set(name, fixtureUrl);
    Deno.env.set(key, 'fixture-key');
    globalThis.fetch = (input, init) => {
      equal(String(input), fixtureUrl + '/auth/v1/user');
      const token = new Headers(init?.headers).get('authorization');
      if (token !== 'Bearer ' + aal1 && token !== 'Bearer ' + aal2) {
        return Promise.resolve(Response.json({ message: 'Invalid token' }, { status: 401 }));
      }
      return Promise.resolve(Response.json({ id: userId, factors: [{ factor_type: 'totp', status }] }));
    };
    const endpoint = handler(async request => ({ body: { user: await authenticatedUser(request) } }));
    const request = (token: string) => endpoint(new Request('http://localhost', {
      method: 'POST', headers: { authorization: 'Bearer ' + token }
    }));
    equal((await request(aal1)).status, 200);
    status = 'verified';
    const blocked = await request(aal1);
    equal(blocked.status, 401);
    equal((await blocked.json()).error, 'mfa_required');
    equal((await request(aal2)).status, 200);
    equal((await request(aal2 + '-invalid')).status, 401);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) Deno.env.delete(name); else Deno.env.set(name, originalUrl);
    if (originalKey === undefined) Deno.env.delete(key); else Deno.env.set(key, originalKey);
  }
});

Deno.test('request reader rejects malformed or oversized payloads', async () => {
  const endpoint = handler(async request => ({ body: await input(request) }));
  for (const [body, expected] of [['{', 400], [JSON.stringify({ value: 'x'.repeat(16_384) }), 413]] as const) {
    const response = await endpoint(new Request('http://localhost', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body
    }));
    equal(response.status, expected);
  }
});
