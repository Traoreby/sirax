import { url } from '../content';
import type { Locale } from '../content';

export const simulationPages = ['simulation', 'simulationCompany', 'simulationAdmin'] as const;
export type SimulationPageKey = typeof simulationPages[number];
export function isSimulationPage(page: unknown): page is SimulationPageKey {
  return simulationPages.some(value => value === page);
}
export type AccountFlow = 'wallet' | 'transfer' | 'market' | 'company' | SimulationPageKey;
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
  if (explicit === 'wallet' || explicit === 'transfer' || explicit === 'market' || explicit === 'company' || isSimulationPage(explicit)) return explicit;
  return saved === 'transfer' || saved === 'market' || saved === 'company' || isSimulationPage(saved) ? saved : 'wallet';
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
