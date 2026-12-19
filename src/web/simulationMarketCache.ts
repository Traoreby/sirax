import type { SimulationSnapshot } from '../../supabase/brvm-simulation/integration/store';

export const marketCacheMaxAge = 5 * 60_000;
const key = 'sirax.simulation.market.v1';
const selectionKey = 'sirax.simulation.selection.v1';
export type MarketCacheEntry = { data: SimulationSnapshot; receivedAt: number; reused?: boolean };

export function readMarketCache(owner: string): MarketCacheEntry | undefined {
  try {
    const item = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    const age = Date.now() - item?.receivedAt;
    if (item?.owner === owner && age >= 0 && age < marketCacheMaxAge &&
      item.data?.kind === 'simulation' && Array.isArray(item.data.equities)) {
      return {data:item.data, receivedAt:item.receivedAt};
    }
  } catch { /* Storage is optional. */ }
}

export function writeMarketCache(owner: string, entry: MarketCacheEntry) {
  try {
    sessionStorage.setItem(key, JSON.stringify({owner, ...entry,
      data:{...entry.data, history:[], compositeHistory:[]}}));
  } catch { /* The market remains available in memory. */ }
}

export function clearMarketCache() {
  try {
    sessionStorage.removeItem(key);
    sessionStorage.removeItem(selectionKey);
  } catch { /* Storage is optional. */ }
}

export function saveMarketSelection(owner: string, search: string) {
  try { sessionStorage.setItem(selectionKey, JSON.stringify({owner, search})); } catch { /* Storage is optional. */ }
}

export function takeMarketSelection(owner: string) {
  try {
    const value = JSON.parse(sessionStorage.getItem(selectionKey) ?? 'null');
    sessionStorage.removeItem(selectionKey);
    if (value?.owner === owner && typeof value.search === 'string') return value.search;
  } catch { /* Storage is optional. */ }
  return '';
}
