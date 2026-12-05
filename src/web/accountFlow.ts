import { url } from '../content';
import type { Locale } from '../content';

export type AccountFlow = 'wallet' | 'transfer' | 'market' | 'company';
type AuthPage = 'login' | 'register';
const flowKey = 'sirax.account-flow';

export function accountSearch(flow: AccountFlow) {
  return '?flow=' + flow;
}

export function accountPath(lang: Locale, page: AuthPage, flow: AccountFlow) {
  return url(lang, page) + accountSearch(flow);
}

export function readAccountFlow(search: string, saved: string | null): AccountFlow {
  const explicit = new URLSearchParams(search).get('flow');
  if (explicit === 'wallet' || explicit === 'transfer' || explicit === 'market' || explicit === 'company') return explicit;
  return saved === 'transfer' || saved === 'market' || saved === 'company' ? saved : 'wallet';
}

export function restoreAccountFlow(): AccountFlow {
  const search = window.location.search;
  try {
    const flow = readAccountFlow(search, sessionStorage.getItem(flowKey));
    sessionStorage.setItem(flowKey, flow);
    return flow;
  } catch {
    return readAccountFlow(search, null);
  }
}
