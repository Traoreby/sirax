export const marketIndices = ['BRVM Composite', 'BRVM 30', 'BRVM Prestige'] as const;
export type MarketIndex = (typeof marketIndices)[number];

export interface MarketReference {
  date: string;
  timestamp?: string;
}

export interface MarketEquity {
  symbol: string;
  name: string;
  issuer?: CatalogueIssuer;
  sector: { id: string; fr: string; en: string } | null;
  quote: (MarketReference & { price: number | null; changePercent: number | null; volume: number | null }) | null;
}

export interface MarketSnapshot {
  coverage?: 'pilot';
  source: { name: string; url: string };
  reference: MarketReference;
  session: 'open' | 'closed' | 'suspended' | null;
  indices: Partial<Record<MarketIndex, MarketReference & {
    level: number | null; changePoints: number | null; changePercent: number | null;
  }>>;
  volume: number | null;
  tradedValue: number | null;
  equities: readonly MarketEquity[] | null;
}

export const catalogueSectors = {
  CB: { fr: 'Consommation de base', en: 'Consumer staples' },
  CD: { fr: 'Consommation discrétionnaire', en: 'Consumer discretionary' },
  FIN: { fr: 'Services financiers', en: 'Financial services' },
  ENE: { fr: 'Énergie', en: 'Energy' },
  IND: { fr: 'Industriels', en: 'Industrials' },
  SPU: { fr: 'Services publics', en: 'Utilities' },
  TEL: { fr: 'Télécommunications', en: 'Telecommunications' }
} as const;
export const catalogueSegments = {
  P: { fr: 'Prestige', en: 'Prestige' }, M: { fr: 'Principal', en: 'Main' }, C: { fr: 'Croissance', en: 'Growth' }
} as const;
export const catalogueStatuses = {
  listed: { fr: 'Inscrite à la cote', en: 'Listed' }, suspended: { fr: 'Suspendue', en: 'Suspended' },
  delisted: { fr: 'Radiée', en: 'Delisted' }, unverified: { fr: 'À vérifier', en: 'Unverified' }
} as const;

export interface CatalogueIssuer {
  id: string; symbol: string; name: string; country: string; sector: keyof typeof catalogueSectors;
  segment: keyof typeof catalogueSegments; status: keyof typeof catalogueStatuses; aliases: string[];
  source: string; observedOn: string; listingDate?: string; statusSince?: string; sessionStatus?: 'not_quoted';
  detailSource?: string; website?: string; websiteSource?: string;
  overview?: { fr: string; en: string };
}

export function marketSymbol(input: string | null | undefined) {
  const symbol = input?.trim().toUpperCase();
  return symbol && /^[A-Z0-9]{1,16}$/.test(symbol) ? symbol : undefined;
}

export interface MarketServices {
  read(): Promise<MarketSnapshot | null>;
  catalogue?(): Promise<readonly CatalogueIssuer[]>;
  company?(symbol: string): Promise<CatalogueIssuer | null>;
  companyArchive?(symbol: string): Promise<string | undefined>;
}

export type MarketDirection = '' | 'up' | 'down' | 'flat';
export const marketPageSize = 20;

function normalized(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function sessionChange(equity: MarketEquity, date: string) {
  return equity.quote?.date === date ? equity.quote.changePercent : null;
}

export function filterMarketEquities(equities: readonly MarketEquity[], query: string, sector: string,
  direction: MarketDirection, date: string, locale: string) {
  const search = normalized(query.trim());
  const byName = new Intl.Collator(locale, { sensitivity: 'base' });
  return equities.filter(equity => {
    if (search && ![equity.name, equity.symbol, ...(equity.issuer?.aliases ?? [])].some(value => normalized(value).includes(search))) return false;
    if (sector && equity.sector?.id !== sector) return false;
    if (!direction) return true;
    const change = sessionChange(equity, date);
    if (change === null) return false;
    return direction === 'up' ? change > 0 : direction === 'down' ? change < 0 : change === 0;
  }).sort((a, b) => byName.compare(a.name, b.name) || byName.compare(a.symbol, b.symbol));
}

export function marketMovers(equities: readonly MarketEquity[], date: string) {
  const movements = equities.flatMap(equity => {
    const change = sessionChange(equity, date);
    return change === null ? [] : [{ equity, change }];
  });
  const bySymbol = (a: MarketEquity, b: MarketEquity) => a.symbol.localeCompare(b.symbol);
  const up = movements.filter(row => row.change > 0).sort((a, b) => b.change - a.change || bySymbol(a.equity, b.equity));
  const down = movements.filter(row => row.change < 0).sort((a, b) => a.change - b.change || bySymbol(a.equity, b.equity));
  return {
    gainers: up.slice(0, 5).map(row => row.equity),
    losers: down.slice(0, 5).map(row => row.equity),
    up: movements.length === equities.length ? up.length : null,
    down: movements.length === equities.length ? down.length : null,
    hasChanges: movements.length > 0
  };
}
