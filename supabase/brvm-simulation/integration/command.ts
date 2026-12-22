import { marketSymbol } from '../../../src/core/market.ts';
import { input, RequestError, requestId, text } from '../../functions/_shared/requests.ts';
import type { MarketView, SimulationTimings } from './store.ts';
import type { SimulationIdentityMode } from './identity.ts';

type Identity = { user: string; session: string; aal: 'aal1' | 'aal2' };
type Dependencies = {
  enforceWallClock?: boolean;
  identify(request: Request, timings?: SimulationTimings, mode?: SimulationIdentityMode): Promise<Identity>;
  readMarket(symbol: string | undefined, view: MarketView, timings?: SimulationTimings): Promise<unknown>;
  wallet(statement: string, params: unknown[]): Promise<unknown>;
  admin(statement: string, params: unknown[]): Promise<unknown>;
};

function invalid(): never {
  throw new RequestError(400, 'invalid_request');
}

function whole(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.length > max || !/^[0-9]+$/.test(value) || BigInt(value) < 1n) invalid();
  return value;
}

function candidateSymbol(value: unknown) {
  const found = typeof value === 'string' ? marketSymbol(value) : undefined;
  if (!found) invalid();
  return found;
}

function optionalChoice(value: unknown, choices: readonly string[]) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !choices.includes(value)) invalid();
  return value;
}

function optionalDate(value: unknown) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) invalid();
  const parsed = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0,10) !== value || value.startsWith('0000')) invalid();
  return value;
}

function historyFilters(data: Record<string, unknown>) {
  const from = optionalDate(data.from), to = optionalDate(data.to);
  if (from && to && from > to) invalid();
  if (data.query != null && (typeof data.query !== 'string' || data.query.length > 80)) invalid();
  const query = typeof data.query === 'string' ? data.query.trim() || null : null;
  if (data.symbols != null && (typeof data.symbols !== 'string' || data.symbols.length > 1000)) invalid();
  const symbols = typeof data.symbols === 'string' && data.symbols
    ? data.symbols.split(',').map(candidateSymbol) : [];
  if (symbols.length > 48) invalid();
  return [from, to, query, query ? symbols.join(',') : ''];
}

export function simulationCommand(deps: Dependencies) {
  return async (request: Request, timings?: SimulationTimings): Promise<{ body: unknown }> => {
    const { resource, write, payload, symbol, before, period } = await input(request);
    if (typeof write !== 'boolean' || !payload || typeof payload !== 'object' || Array.isArray(payload)) invalid();
    const data = payload as Record<string, unknown>;
    try {
      if (!write && (resource === 'wallet' || resource === 'portfolio' || resource === 'orders' ||
          resource === 'order-history' || resource === 'order-detail' || resource === 'cash-statement')) {
        const identity = await deps.identify(request, timings, 'protected-read');
        const periodValue = period ?? '0';
        if (resource === 'portfolio' && periodValue !== '0' && periodValue !== '5' && periodValue !== '30') invalid();
        const {sql, args} = resource === 'order-detail'
          ? {sql:'sirax_brvm_simulation.order_history_detail($1,$4)', args:[requestId(data.id)]}
          : resource === 'order-history'
            ? {sql:"sirax_brvm_simulation.order_history_page($1,$4,$5,$6,$7,string_to_array($8,','),$9,$10,$11)",
              args:[before == null ? null : whole(before,18), ...historyFilters(data),
                optionalChoice(data.side,['buy','sell']), optionalChoice(data.kind,['market','limit']),
                optionalChoice(data.status,['pending','partial','filled','cancelled','rejected'])]}
          : resource === 'cash-statement'
            ? {sql:"sirax_brvm_simulation.cash_statement_page($1,$4,$5,$6,$7,string_to_array($8,','),$9,$10)",
              args:[before == null ? null : whole(before,18), ...historyFilters(data),
                optionalChoice(data.direction,['credit','debit']), optionalChoice(data.kind,['initial','deposit','buy','sell'])]}
          : resource === 'wallet'
          ? {sql: 'public.sirax_wallet_read($1,$4)', args: [before == null ? null : requestId(before)]}
          : resource === 'portfolio'
            ? {sql: 'sirax_brvm_simulation.portfolio_report($1,$4,$5)', args: [Number(periodValue), before == null ? null : whole(before, 18)]}
            : {sql: 'sirax_brvm_simulation.order_snapshot($1,$4)', args: [before == null ? null : whole(before, 18)]};
        const started = performance.now();
        const result = await deps.wallet(`with access as materialized (
          select sirax_brvm_simulation.active_session($1,$2,$3) as allowed
        ) select jsonb_build_object('allowed', allowed, 'value', case when allowed then ${sql} end) as result from access`,
        [identity.user, identity.session, identity.aal, ...args]) as {allowed?: boolean; value?: unknown};
        if (timings) timings.protectedRead = performance.now() - started;
        if (result?.allowed !== true) throw new RequestError(401, 'auth_required');
        return {body: resource === 'wallet' ? {wallet: result.value} : result.value};
      }
      const identity = await deps.identify(request, timings, resource === 'market' && !write ? 'market' : 'full');
      const user = identity.user;
      const query = async (name: string, params: unknown[]) => {
        const started = performance.now();
        try {
          return {body: await deps.wallet('select sirax_brvm_simulation.' + name + ' as result', [user, ...params])};
        } finally {
          if (timings) timings[resource === 'orders' ? data.action === 'estimate' ? 'orderEstimate' :
            data.action === 'cancel' ? 'orderCancel' : 'orderPlace' : 'walletMutation'] = performance.now() - started;
        }
      };
      if (resource === 'market' && !write) {
        const view = data.view ?? 'full';
        if (view === 'access') {
          if (timings) timings.marketAccess = 1;
          return {body: {kind: 'simulation', allowed: true}};
        }
        if (view !== 'full' && view !== 'summary' && view !== 'history') invalid();
        return { body: await deps.readMarket(symbol == null ? undefined : candidateSymbol(symbol), view, timings) };
      }
      if (resource === 'wallet') {
        if (data.action !== 'create' && data.action !== 'deposit') invalid();
        const result = await query('fund_portfolio($1,$2,$3,$4)', [data.action, requestId(data.id), whole(data.amount, 18)]);
        return { body: { wallet: result.body } };
      }
      if (resource === 'orders') {
        if (data.action === 'cancel') return await query('cancel_order($1,$2)', [requestId(data.id)]);
        if ((data.action !== 'place' && data.action !== 'estimate') || (data.side !== 'buy' && data.side !== 'sell') ||
            (data.kind !== 'market' && data.kind !== 'limit')) invalid();
        const ticket = [candidateSymbol(data.symbol), data.side, data.kind, whole(data.quantity, 10),
          data.kind === 'limit' ? whole(data.limit, 10) : null, deps.enforceWallClock !== false];
        if (data.action === 'estimate') return await query('estimate_order($1,$2,$3,$4,$5,$6,$7)', ticket);
        return await query('place_order($1,$2,$3,$4,$5,$6,$7,$8)', [requestId(data.id), ...ticket]);
      }
      if (resource === 'instruments') {
        if (identity.aal !== 'aal2') throw new RequestError(403, 'mfa_required');
        const action = write ? data.action : 'read';
        if (action !== 'read' && action !== 'enable' && action !== 'disable') invalid();
        return { body: await deps.admin('select sirax_brvm_simulation.admin_instruments($1,$2,$3,$4,$5) as result',
          [user, identity.session, action, write ? candidateSymbol(data.symbol) : null, write ? text(data.reason, 240) : null]) };
      }
      if (resource === 'admin') {
        if (identity.aal !== 'aal2') throw new RequestError(403, 'mfa_required');
        const action = write ? data.action : 'read';
        if (write && action !== 'pause' && action !== 'resume' && action !== 'configure') invalid();
        const reason = write ? text(data.reason, 240) : null;
        if (action === 'configure' && (typeof data.minutes !== 'number' || ![5, 10, 15].includes(data.minutes) ||
          typeof data.volatility !== 'number' || !Number.isInteger(data.volatility) || data.volatility < 1 || data.volatility > 800)) invalid();
        return { body: await deps.admin('select sirax_brvm_simulation.admin_engine($1,$2,$3,$4,$5,$6) as result',
          [user, identity.session, action, reason, action === 'configure' ? data.minutes : null, action === 'configure' ? data.volatility : null]) };
      }
      invalid();
    } catch (error) {
      if (error instanceof RequestError) throw error;
      const code = typeof error === 'object' && error && 'code' in error ? error.code : '';
      if (code === '57014' || code === 'CONNECT_TIMEOUT') throw new RequestError(504, 'simulation_timeout');
      if (code === 'PT403') throw new RequestError(403, 'forbidden');
      if (code === 'PT404') throw new RequestError(404, 'wallet_not_found');
      if (code === 'PT409' || code === '23505') {
        const message = error instanceof Error ? error.message : '';
        throw new RequestError(409, ['instrument_disabled', 'engine_paused', 'stale_quote'].includes(message) ? message : 'request_conflict');
      }
      if (code === '22023' || code === '23514') invalid();
      throw error;
    }
  };
}
