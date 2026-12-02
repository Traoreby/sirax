import { hydrateRoot } from 'react-dom/client';
import { locales, slugs } from '../content';
import type { PageKey } from '../content';
import { App } from './App';

const root = document.getElementById('root');
const lang = locales.find(locale => locale === document.documentElement.lang);
const page = root?.dataset.page;
if (root && lang && page && Object.prototype.hasOwnProperty.call(slugs, page)) {
  hydrateRoot(root, <App lang={lang} page={page as PageKey} />);
}
