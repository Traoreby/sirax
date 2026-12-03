import { database, databaseError, handler, input, locale, RequestError, requestId, text } from '../_shared/requests.ts';

Deno.serve(handler(async request => {
  const body = await input(request);
  const { kind } = body;
  if (kind !== 'contact' && kind !== 'consultation') throw new RequestError(400, 'invalid_request');
  const email = text(body.email, 254).toLowerCase();
  const [local] = email.split('@');
  if (!/^[a-z0-9.!#$%&'*+/=?^_{|}~-]+@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(email) ||
    local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    throw new RequestError(400, 'invalid_request');
  }
  const id = requestId(body.id);
  const data = { name: text(body.name, 100), email, message: text(body.message, 2000),
    ...(kind === 'contact' ? { subject: text(body.subject, 150) } : {}) };
  const saved = await database().rpc('sirax_submit_request', {
    p_kind: kind, p_id: id, p_locale: locale(body.locale), p_data: data, p_user_id: null
  });
  if (saved.error) databaseError(saved.error.code);
  if (saved.data !== id) throw new RequestError(503, 'service_error');
  return { status: 201, body: { id } };
}));
