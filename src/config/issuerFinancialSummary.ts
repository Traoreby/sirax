import documents from './companyArchiveDocuments.json';

type Metric = 'revenue' | 'bankingIncome' | 'operatingIncome' | 'netIncome' | 'assets' | 'equity' | 'eps';
type FinancialSummary = {
  periodEnd: string;
  status: 'published' | 'provisional' | 'unaudited';
  consolidated?: boolean;
  values: Partial<Record<Metric, number>>;
};

// Amounts are millions of XOF, except EPS (XOF per share).
// Each row is transcribed from the issuer's linked original publication.
const summaries: Record<string, FinancialSummary> = {
  ABJC: {periodEnd:'2025-12-31', status:'provisional', values:{revenue:13298, operatingIncome:2220, netIncome:1331, assets:9632, equity:5512, eps:122}},
  NTLC: {periodEnd:'2025-12-31', status:'published', values:{revenue:233261.162741, operatingIncome:37687.318144, netIncome:18426.899479, assets:189958.727992}},
  ONTBF: {periodEnd:'2025-12-31', status:'published', values:{revenue:146176.657128, operatingIncome:25665.215120, netIncome:15886.921152}},
  SMBC: {periodEnd:'2025-12-31', status:'published', values:{revenue:206740, operatingIncome:17828, netIncome:13075, assets:180003, equity:42913}},
  SOGC: {periodEnd:'2025-12-31', status:'published', values:{operatingIncome:17061.019, netIncome:12492.623}},
  SAFC: {periodEnd:'2025-12-31', status:'published', values:{bankingIncome:5735, operatingIncome:906, netIncome:701}},
  PALC: {periodEnd:'2026-03-31', status:'published', values:{revenue:49384.116, netIncome:1594.480}},
  CABC: {periodEnd:'2026-03-31', status:'published', values:{revenue:3793.9, netIncome:-221.7}},
  SPHC: {periodEnd:'2026-03-31', status:'published', values:{revenue:71772, operatingIncome:4456, netIncome:2633}},
  BICC: {periodEnd:'2026-03-31', status:'published', values:{bankingIncome:21214, netIncome:10387}},
  BICB: {periodEnd:'2026-03-31', status:'unaudited', values:{bankingIncome:14600, netIncome:8000}},
  ECOC: {periodEnd:'2026-03-31', status:'unaudited', values:{bankingIncome:30846, netIncome:13040, assets:2058890}},
  SGBC: {periodEnd:'2026-03-31', status:'unaudited', values:{bankingIncome:65644, netIncome:23976}},
  LNBB: {periodEnd:'2026-06-30', status:'published', values:{revenue:49937}},
  TTLC: {periodEnd:'2026-06-30', status:'published', values:{revenue:326108, operatingIncome:8221, netIncome:5643}},
  TTLS: {periodEnd:'2026-06-30', status:'published', values:{revenue:209357, operatingIncome:7348}},
  SDCC: {periodEnd:'2026-09-30', status:'published', values:{revenue:126464, operatingIncome:3681, netIncome:2133}},
  ETIT: {periodEnd:'2026-06-30', status:'published', consolidated:true, values:{bankingIncome:721318}},
  BBGC: {periodEnd:'2026-09-30', status:'published', values:{bankingIncome:59300, netIncome:23800}},
  FTSC: {periodEnd:'2025-12-31', status:'published', values:{revenue:32108.628, netIncome:465.981, assets:39148.981}},
  SCRC: {periodEnd:'2026-06-30', status:'unaudited', values:{revenue:42256.666676, operatingIncome:-1090.826156, netIncome:-4787.976545}},
  ORAC: {periodEnd:'2026-09-30', status:'published', consolidated:true, values:{revenue:1012000, netIncome:141000}},
  SHEC: {periodEnd:'2026-09-30', status:'unaudited', values:{revenue:467691, operatingIncome:9280, netIncome:4745}},
  BOABF: {periodEnd:'2026-09-30', status:'published', values:{bankingIncome:45706, netIncome:18051}}
};

export function issuerFinancialSummary(symbol: string) {
  const summary = Object.hasOwn(summaries, symbol) ? summaries[symbol] : undefined;
  const document = documents.find(row => row.symbol === symbol && row.status === 'available');
  return summary && document ? {...summary, source: document.fileUrl} : undefined;
}
