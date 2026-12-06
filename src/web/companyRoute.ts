import { url } from '../content';
import type { Locale } from '../content';
import { companyProfile } from '../config/marketCompanies';
import { accountPath } from './accountFlow';

const companyFlowKey = 'sirax.company-flow';
const companyAnchorKey = 'sirax.sonatel-anchor';
export const sonatelSectionIds = ['company-overview', 'company-quotes', 'company-financials', 'company-documents'] as const;

export function sonatelAnchor(fragment: string) {
  return fragment === '#company-history' || sonatelSectionIds.some(id => fragment === '#' + id) ? fragment : '';
}

export function rememberSonatelAnchor(fragment: string) {
  try {
    const anchor = sonatelAnchor(fragment);
    if (anchor) sessionStorage.setItem(companyAnchorKey, anchor);
    else sessionStorage.removeItem(companyAnchorKey);
  } catch { /* The regular company login still works without session storage. */ }
}

export function consumeSonatelAnchor() {
  try {
    const anchor = sonatelAnchor(sessionStorage.getItem(companyAnchorKey) ?? '');
    sessionStorage.removeItem(companyAnchorKey);
    return anchor;
  } catch { return ''; }
}

export function companySearch(symbol?: string) {
  const company = companyProfile(symbol);
  return company ? '&symbol=' + encodeURIComponent(company.symbol) : '';
}

export function companyUrl(lang: Locale, symbol?: string, fragment = '') {
  const company = companyProfile(symbol);
  if (!company) return url(lang, 'market');
  const anchor = company.symbol === 'SNTS' ? sonatelAnchor(fragment) : '';
  return url(lang, 'company') + '?symbol=' + encodeURIComponent(company.symbol) + anchor;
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
