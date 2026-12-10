import { catalogueSectors } from '../core/market.ts';
import type { CatalogueIssuer, MarketEquity } from '../core/market.ts';

type LocalizedText = { fr: string; en: string };

export interface CompanyProfile {
  symbol: string;
  name: string;
  legalName: string;
  sector: NonNullable<MarketEquity['sector']>;
  country: LocalizedText;
  foundedYear: number;
  listingDate: string;
  overview: LocalizedText;
  activities: LocalizedText;
  sources: { listing: string; overview: string; history: string; reports: string };
}

export const marketCompanies: readonly CompanyProfile[] = [
  {
    symbol: 'SNTS',
    name: 'Sonatel',
    legalName: 'Société Nationale des Télécommunications du Sénégal',
    sector: { id: 'telecommunications', fr: 'Télécommunications', en: 'Telecommunications' },
    country: { fr: 'Sénégal', en: 'Senegal' },
    foundedYear: 1985,
    listingDate: '1998-10-02',
    overview: {
      fr: 'Groupe de télécommunications d’origine sénégalaise, Sonatel fournit des services aux particuliers et aux entreprises.',
      en: 'Sonatel is a telecommunications group founded in Senegal that serves consumers and businesses.'
    },
    activities: {
      fr: 'Ses activités couvrent la téléphonie fixe et mobile, l’accès à Internet, la télévision et les services de données.',
      en: 'Its activities include fixed-line and mobile telephony, internet access, television and data services.'
    },
    sources: {
      listing: 'https://www.brvm.org/fr/emetteurs/societes-cotees/societe-nationale-de-telecommunication-du-senegal-sonatel',
      overview: 'https://sonatel.sn/groupe-sonatel',
      history: 'https://sonatel.sn/groupe-sonatel/notre-histoire/',
      reports: 'https://www.brvm.org/fr/rapports-societe-cotes/sonatel'
    }
  }
];

export function companyProfile(symbol: string | null | undefined) {
  const code = symbol?.trim().toUpperCase();
  return marketCompanies.find(profile => profile.symbol === code);
}

export function companyCatalogue(equities: readonly MarketEquity[] | null | undefined, issuers: readonly CatalogueIssuer[] = []): readonly MarketEquity[] {
  const published = new Map(issuers.map(issuer => [issuer.symbol, issuer]));
  const rows = (equities ?? []).filter(row => row.symbol === 'SNTS' || published.has(row.symbol));
  const listed = new Set(rows.map(row => row.symbol.toUpperCase()));
  const merge = (issuer: CatalogueIssuer, quote: MarketEquity['quote']): MarketEquity => ({
    symbol: issuer.symbol, name: issuer.name, issuer, sector: { id: issuer.sector, ...catalogueSectors[issuer.sector] },
    quote: issuer.status === 'listed' && !(issuer.sessionStatus === 'not_quoted' && quote?.date === issuer.observedOn) ? quote : null
  });
  return [...rows.map(row => {
    const issuer = published.get(row.symbol);
    return issuer ? merge(issuer, row.quote) : row;
  }), ...issuers.filter(issuer => !listed.has(issuer.symbol)).map(issuer => merge(issuer, null)), ...marketCompanies.filter(company => !listed.has(company.symbol) && !published.has(company.symbol)).map(company => ({
    symbol: company.symbol, name: company.name, sector: company.sector, quote: null
  }))];
}
