import { url } from '../content';
import type { Locale } from '../content';
import { companyProfile } from '../config/marketCompanies';
import { accountPath } from './accountFlow';

const companyFlowKey = 'sirax.company-flow';

export function companySearch(symbol?: string) {
  const company = companyProfile(symbol);
  return company ? '&symbol=' + encodeURIComponent(company.symbol) : '';
}

export function companyUrl(lang: Locale, symbol?: string) {
  const company = companyProfile(symbol);
  return company ? url(lang, 'company') + '?symbol=' + encodeURIComponent(company.symbol) : url(lang, 'market');
}

export function companyLoginPath(lang: Locale, symbol?: string) {
  const search = companySearch(symbol);
  return search ? accountPath(lang, 'login', 'company') + search : accountPath(lang, 'login', 'market');
}

export function restoreCompanySymbol(search: string) {
  const params = new URLSearchParams(search);
  let symbol = companyProfile(params.get('symbol'))?.symbol;
  try {
    if (params.has('symbol')) {
      if (symbol) sessionStorage.setItem(companyFlowKey, symbol);
      else sessionStorage.removeItem(companyFlowKey);
    } else {
      symbol = companyProfile(sessionStorage.getItem(companyFlowKey))?.symbol;
    }
  } catch { /* Explicit company routes still work without session storage. */ }
  return symbol;
}
