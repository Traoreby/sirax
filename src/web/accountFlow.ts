import { url } from '../content';
import type { Locale } from '../content';

export type AccountFlow = 'wallet' | 'transfer';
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
  return explicit === 'transfer' || (explicit !== 'wallet' && saved === 'transfer') ? 'transfer' : 'wallet';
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
