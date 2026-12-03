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

Deno.test('request reader rejects malformed or oversized payloads', async () => {
  const endpoint = handler(async request => ({ body: await input(request) }));
  for (const [body, expected] of [['{', 400], [JSON.stringify({ value: 'x'.repeat(16_384) }), 413]] as const) {
    const response = await endpoint(new Request('http://localhost', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body
    }));
    equal(response.status, expected);
  }
});
