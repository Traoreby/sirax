import type { PageKey } from '../content';
import { isSimulationPage } from './accountFlow';

const servicePages = new Set<PageKey>(['request', 'login', 'register', 'wallet', 'market', 'company']);

export type ClientScript = 'client.js' | 'public.js' | 'preview.js' | 'simulation.js';

export function clientScript(page: PageKey): ClientScript {
  if (isSimulationPage(page)) return 'simulation.js';
  if (page === 'simulator') return 'preview.js';
  return servicePages.has(page) ? 'client.js' : 'public.js';
}
