import type { ApprovedMarketHistory } from '../core/marketHistory';

// Add only issuer histories covered by a verified redistribution permission.
const approvedHistories: readonly ApprovedMarketHistory[] = [];

export function approvedMarketHistory(symbol: string) {
  return approvedHistories.find(history => history.symbol === symbol);
}
