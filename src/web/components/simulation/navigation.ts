import { url } from '../../../content';
import type { Locale } from '../../../content';
import { marketSymbol } from '../../../core/market';

const filters = ['q', 'sector', 'segment', 'sort', 'favorites', 'page'] as const;

export function simulationSummaryQuery(symbol?: string) {
  return '?view=summary' + (symbol ? '&symbol=' + encodeURIComponent(symbol) : '');
}

export function simulationCatalogueSearch(search: string) {
  const source = new URLSearchParams(search);
  const selection = new URLSearchParams();
  for (const key of filters) {
    const value = source.get(key);
    if (value) selection.set(key, value);
  }
  return selection;
}

export function simulationHref(path: string, selection: URLSearchParams) {
  const search = selection.toString();
  return path + (search ? '?' + search : '');
}

export function simulationRoute(lang: Locale, pathname: string, search: string) {
  if (pathname === url(lang, 'simulation')) return {page: 'simulation' as const, search, symbol: undefined};
  if (pathname !== url(lang, 'simulationCompany')) return undefined;
  const symbol = marketSymbol(new URLSearchParams(search).get('symbol'));
  return {page: 'simulationCompany' as const, search, symbol};
}
