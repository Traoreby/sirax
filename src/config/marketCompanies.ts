import type { MarketEquity } from '../core/market.ts';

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

export function companyCatalogue(equities: readonly MarketEquity[] | null | undefined): readonly MarketEquity[] {
  const rows = equities ?? [];
  const listed = new Set(rows.map(row => row.symbol.toUpperCase()));
  return [...rows, ...marketCompanies.filter(company => !listed.has(company.symbol)).map(company => ({
    symbol: company.symbol, name: company.name, sector: company.sector, quote: null
  }))];
}
