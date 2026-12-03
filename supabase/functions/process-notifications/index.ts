import { database, databaseError, environment, handler, RequestError } from '../_shared/requests.ts';

async function authorize(request: Request) {
  const presented = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1] ?? '';
  const expected = environment('SIRAX_NOTIFICATION_WORKER_TOKEN');
  const digest = (value: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  const [actual, target] = (await Promise.all([digest(presented), digest(expected)])).map(value => new Uint8Array(value));
  if (actual.reduce((result, value, index) => result | (value ^ target[index]), 0)) {
    throw new RequestError(401, 'auth_required');
  }
}

Deno.serve(handler(async request => {
  await authorize(request);
  const key = environment('SIRAX_RESEND_API_KEY');
  const from = environment('SIRAX_NOTIFICATION_FROM');
  const to = environment('SIRAX_NOTIFICATION_TO');
  const client = database();
  const claim = await client.rpc('sirax_claim_notification');
  if (claim.error) databaseError(claim.error.code);
  if (!claim.data) return { body: { status: 'empty' } };
  const job = claim.data;
  let outcome = 'retry';
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json', 'idempotency-key': 'sirax-' + job.id },
      body: JSON.stringify({
        from, to: [to], subject: 'SIRAX — Nouvelle demande',
        text: 'Catégorie : ' + job.kind + '\nRéférence : ' + job.reference
      }),
      signal: AbortSignal.timeout(10_000)
    });
    if (response.ok) outcome = 'sent';
    else if (response.status !== 408 && response.status !== 409 && response.status !== 429 && response.status < 500) outcome = 'failed';
    await response.body?.cancel();
  } catch {
    // Keep the same provider idempotency key if delivery could not be confirmed.
  }
  const finalized = await client.rpc('sirax_finish_notification', { p_id: job.id, p_lease: job.lease_id, p_outcome: outcome });
  if (finalized.error) databaseError(finalized.error.code);
  if (!finalized.data) throw new RequestError(409, 'lease_lost');
  return { status: outcome === 'sent' ? 200 : 502, body: { status: outcome } };
}, false));
