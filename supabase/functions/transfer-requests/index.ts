import { authenticatedUser, database, databaseError, handler, input, locale, RequestError, requestId, text } from '../_shared/requests.ts';

const purposes = new Set(['personal', 'studies', 'business', 'other']);
const countryNames = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });
const currencies = new Set(Intl.supportedValuesOf('currency'));

Deno.serve(handler(async request => {
  const user = await authenticatedUser(request);
  const body = await input(request);
  const id = requestId(body.id);
  if (body.action === 'read') {
    const result = await database().rpc('sirax_read_transfer', { p_id: id, p_user_id: user });
    if (result.error) databaseError(result.error.code);
    if (!result.data) throw new RequestError(404, 'request_not_found');
    return { body: result.data };
  }
  if (body.action !== 'submit') throw new RequestError(400, 'invalid_request');

  const from = text(body.from, 2), to = text(body.to, 2);
  const send = text(body.send, 3), receive = text(body.receive, 3);
  const amount = text(body.amount, 22);
  const purpose = text(body.purpose, 12);
  if (!/^[A-Z]{2}$/.test(from) || !/^[A-Z]{2}$/.test(to) || !countryNames.of(from) || !countryNames.of(to) ||
    from === to || !currencies.has(send) || !currencies.has(receive) || !purposes.has(purpose) ||
    !/^[0-9]{1,16}(\.[0-9]{1,4})?$/.test(amount) || Number(amount) <= 0) {
    throw new RequestError(400, 'invalid_request');
  }
  const digits = new Intl.NumberFormat('en', { style: 'currency', currency: send }).resolvedOptions().maximumFractionDigits ?? 2;
  if ((amount.split('.')[1]?.length ?? 0) > digits) throw new RequestError(400, 'invalid_request');
  const saved = await database().rpc('sirax_submit_request', {
    p_kind: 'transfer', p_id: id, p_locale: locale(body.locale),
    p_data: { from, to, send, receive, amount, purpose }, p_user_id: user
  });
  if (saved.error) databaseError(saved.error.code);
  if (saved.data !== id) throw new RequestError(503, 'service_error');
  return { status: 201, body: { id } };
}));
