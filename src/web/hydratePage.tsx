import { hydrateRoot } from 'react-dom/client';
import { locales, slugs } from '../content';
import type { PageKey } from '../content';
import type { PublicServices } from '../core/services';
import { App, previewServices } from './App';

export function hydratePage(createServices?: (preview: PublicServices) => PublicServices) {
  const root = document.getElementById('root');
  const lang = locales.find(locale => locale === document.documentElement.lang);
  const page = root?.dataset.page;
  if (root && lang && page && Object.prototype.hasOwnProperty.call(slugs, page)) {
    hydrateRoot(root, <App lang={lang} page={page as PageKey}
      services={createServices?.(previewServices) ?? previewServices} />);
  }
}
