import { hydrateRoot } from 'react-dom/client';
import { locales } from '../content';
import { isSimulationPage } from './accountFlow';
import type { PageKey } from '../content';
import { SimulationApp } from './components/simulation/page';
import { createSupabaseServices } from './supabaseServices';

const root = document.getElementById('root');
const lang = locales.find(locale => locale === document.documentElement.lang);
const page = root?.dataset.page as PageKey | undefined;
if (root && lang && page && isSimulationPage(page)) {
  hydrateRoot(root, <SimulationApp lang={lang} page={page} services={createSupabaseServices()} />);
}
