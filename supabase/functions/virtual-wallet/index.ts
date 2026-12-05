import { authenticatedUser, database, databaseError, handler, input, RequestError, requestId } from '../_shared/requests.ts';

Deno.serve(handler(async request => {
  const user = await authenticatedUser(request);
  const body = await input(request);
  const client = database();
  if (body.action === 'read') {
    const after = body.after === undefined ? null : requestId(body.after);
    const result = await client.rpc('sirax_wallet_read', { p_user_id: user, p_after: after });
    if (result.error?.code === 'PT404') throw new RequestError(404, 'wallet_not_found');
    if (result.error) databaseError(result.error.code);
    return { body: { wallet: result.data } };
  }
  if (body.action !== 'create' && body.action !== 'deposit') throw new RequestError(400, 'invalid_request');
  if (typeof body.amount !== 'string' || !/^[0-9]+$/.test(body.amount)) throw new RequestError(400, 'invalid_request');
  const id = requestId(body.id);
  const result = await client.rpc('sirax_wallet_fund', {
    p_user_id: user, p_action: body.action, p_id: id, p_amount: body.amount
  });
  if (result.error?.code === 'PT404') throw new RequestError(404, 'wallet_not_found');
  if (result.error?.code === 'PT409') throw new RequestError(409, 'request_conflict');
  if (result.error) databaseError(result.error.code);
  return { body: { wallet: result.data } };
}));
