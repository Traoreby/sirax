import type { PageKey } from '../content';

const servicePages = new Set<PageKey>(['request', 'login', 'register', 'wallet', 'market', 'company', 'simulation', 'simulationCompany', 'simulationAdmin']);

export type ClientScript = 'client.js' | 'public.js' | 'preview.js';

export function clientScript(page: PageKey): ClientScript {
  if (page === 'simulator') return 'preview.js';
  return servicePages.has(page) ? 'client.js' : 'public.js';
}
