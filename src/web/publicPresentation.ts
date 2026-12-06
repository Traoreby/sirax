import { articleKeys, serviceKeys } from '../content';
import type { PageKey } from '../content';

export const publicDestinations = ['home', 'about', 'expertise', 'news', 'contact'] as const;
const editorialPages = new Set<PageKey>([
  ...publicDestinations, 'history', 'mission', 'vision', 'consult', ...serviceKeys, ...articleKeys
]);

export function hasPublicPresentation(page: PageKey) {
  return editorialPages.has(page);
}
