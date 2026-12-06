export const documentCategories = ['annual', 'financial', 'interim', 'announcements', 'corporateActions', 'regulatory'] as const;
export type DocumentCategory = typeof documentCategories[number];
export type DocumentType = 'annualReport' | 'statements' | 'activityReport' | 'pressRelease' | 'dividendNotice' | 'splitNotice' | 'regulatoryDecision';
export type DocumentPeriod = 'year' | 'q1' | 'h1' | 'nineMonths' | 'q3' | 'event';

export interface CompanyDocument {
  id: string;
  symbol: string;
  company: string;
  officialTitle: string;
  englishTitle: string;
  category: DocumentCategory;
  type: DocumentType;
  year: number;
  period: DocumentPeriod;
  publishedAt?: string;
  publisher: string;
  sourceUrl: string;
  fileUrl?: string;
  originalFilename?: string;
  language: 'fr' | 'en';
  format: 'PDF' | 'HTML';
  bytes?: number;
  verifiedAt: string;
  status: 'available' | 'unavailable' | 'unpublished';
}

export interface DocumentFilters {
  query: string;
  category: DocumentCategory | '';
  publicationYear: string;
  reference: string;
  type: DocumentType | '';
}

export const emptyDocumentFilters: DocumentFilters = { query: '', category: '', publicationYear: '', reference: '', type: '' };

export function documentReference(document: CompanyDocument) {
  return `${document.year}:${document.period}`;
}

const officialHosts = new Set(['www.brvm.org', 'brvm.org', 'bfin.brvm.org', 'sonatel.sn', 'www.sonatel.sn', 'amf-umoa.org', 'www.amf-umoa.org']);

function officialFileKey(url: string) {
  const match = /^https:\/\/([a-z0-9.-]+)(\/[^\\\s?#]*)?(?:[?#][^\s\\]*)?$/i.exec(url);
  const host = match?.[1].toLowerCase();
  return host && officialHosts.has(host) ? host + (match?.[2] ?? '/') : '';
}

export function verifiedCompanyDocuments(documents: readonly CompanyDocument[], symbol: string) {
  const ids = new Set<string>();
  const files = new Set<string>();
  return documents.filter(document => {
    if (document.symbol !== symbol || ids.has(document.id)) return false;
    const source = officialFileKey(document.sourceUrl);
    const file = document.fileUrl ? officialFileKey(document.fileUrl) : source;
    if (!source || !file) return false;
    // A source page may host several publications. Only the original file, or an HTML publication, identifies a duplicate URL.
    const identity = document.fileUrl || document.format === 'HTML' ? file : '';
    if (identity && files.has(identity)) return false;
    if (identity) files.add(identity);
    ids.add(document.id);
    return true;
  }).sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '') || a.id.localeCompare(b.id));
}

const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function filterCompanyDocuments(documents: readonly CompanyDocument[], filters: DocumentFilters,
  keywords: (document: CompanyDocument) => string) {
  const tokens = normalize(filters.query).split(' ').filter(Boolean);
  return documents.filter(document => {
    if (filters.category && document.category !== filters.category) return false;
    if (filters.publicationYear && document.publishedAt?.slice(0, 4) !== filters.publicationYear) return false;
    if (filters.reference && documentReference(document) !== filters.reference) return false;
    if (filters.type && document.type !== filters.type) return false;
    const text = normalize(`${document.officialTitle} ${document.englishTitle} ${document.publisher} ${document.year} ${document.publishedAt ?? ''} ${keywords(document)}`);
    return tokens.every(token => text.includes(token));
  });
}
