export const portfolioCategories = ['listed-equities', 'listed-bonds', 'unlisted-equities', 'unlisted-bonds', 'funds'] as const;
export type PortfolioCategory = (typeof portfolioCategories)[number];

export function portfolioCategoryHash(category: PortfolioCategory) {
  return '#positions/' + category;
}

export function portfolioCategory(hash: string) {
  return portfolioCategories.find(category => portfolioCategoryHash(category) === hash);
}

export function walletReport(hash: string) {
  if (hash === '#history') return 'orders';
  if (hash === '#cash-movements') return 'cash';
  return undefined;
}

export function activeWalletHash(hash: string) {
  if (hash === '#performance') return '#positions';
  if (hash === '#discover') return '#dashboard';
  return hash;
}
