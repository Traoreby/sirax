import { hydrateRoot } from 'react-dom/client';
import { locales, slugs } from '../content';
import type { PageKey } from '../content';
import { App, previewServices } from './App';
import { createSupabaseServices } from './supabaseServices';

const root = document.getElementById('root');
const lang = locales.find(locale => locale === document.documentElement.lang);
const page = root?.dataset.page;
if (root && lang && page && Object.prototype.hasOwnProperty.call(slugs, page)) {
  const needsSupabase = ['contact', 'consult', 'request', 'login', 'register', 'wallet', 'market'].includes(page);
  hydrateRoot(root, <App lang={lang} page={page as PageKey}
    services={needsSupabase ? createSupabaseServices(previewServices) : previewServices} />);
}
