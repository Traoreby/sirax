import type { PageKey } from '../content';

const servicePages = new Set<PageKey>(['contact', 'consult', 'request', 'login', 'register', 'wallet', 'market']);

export type ClientScript = 'client.js' | 'public.js';

export function clientScript(page: PageKey): ClientScript {
  return servicePages.has(page) ? 'client.js' : 'public.js';
}
