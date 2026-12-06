import type { CompanyFinancialData } from '../core/companyFinancials';

const statements2025 = {
  url: 'https://www.brvm.org/fr/sonatel-sn-etats-financiers-et-attestation-des-commissaires-aux-comptes-exercice-2025',
  publishedAt: '2026-02-16'
};
const report2024 = {
  url: 'https://www.brvm.org/fr/node/1210129', publishedAt: '2025-04-18'
};
const release2024 = {
  url: 'https://sonatel.sn/resultats-consolides-du-groupe-sonatel-senegal-mali-guinee-guinee-bissau-sierra-leone-au-31-decembre-2024/'
};
const release2025 = {
  url: 'https://sonatel.sn/resultats-consolides-du-groupe-sonatel-senegal-mali-guinee-guinee-bissau-sierra-leone-au-31-decembre-2025/',
  publishedAt: '2026-02-16'
};
const dividendGross = { url: 'https://sonatel.sn/sonatel-group-2025-annual-report/', publishedAt: '2026-04-30' };

const financialsBySymbol: Readonly<Record<string, CompanyFinancialData | undefined>> = {
  SNTS: {
    openingBalance: { year: 2022, assets: 2252192, equity: 898523, source: report2024 },
    historicalShareBasis: true,
    annual: [
      {
        year: 2023, periodEnd: '2023-12-31', source: report2024, release: release2024,
        revenue: 1620701, operatingIncome: 515709, netIncome: 331748, taxExpense: 164716, eps: 2794, ebitdaal: 747500, capex: 253500,
        assets: 2573858, nonCurrentAssets: 1501527, currentAssets: 1072331, fixedAssets: 1000314,
        equity: 1065724, shortDebt: 214819, longDebt: 167129, currentLiabilities: 1270168, cash: 400024, operatingCashFlow: 643077
      },
      {
        year: 2024, periodEnd: '2024-12-31', source: statements2025, release: release2025,
        revenue: 1776443, operatingIncome: 619523, netIncome: 393662, taxExpense: 202593, eps: 3288, ebitdaal: 839200, capex: 300500,
        assets: 3105287, nonCurrentAssets: 1634589, currentAssets: 1470698, fixedAssets: 1120744,
        equity: 1274638, shortDebt: 219081, longDebt: 241468, currentLiabilities: 1504207, cash: 460360, operatingCashFlow: 659991
      },
      {
        year: 2025, periodEnd: '2025-12-31', source: statements2025, release: release2025,
        revenue: 1923122, operatingIncome: 669792, netIncome: 413588, taxExpense: 235398, eps: 3420, ebitdaal: 921200, capex: 288600,
        assets: 3270175, nonCurrentAssets: 1626021, currentAssets: 1644154, fixedAssets: 1143487,
        equity: 1399263, shortDebt: 170026, longDebt: 232660, currentLiabilities: 1567737, cash: 536105, operatingCashFlow: 681606
      }
    ],
    interim: [
      { kind: 'q1', periodStart: '2026-01-01', periodEnd: '2026-03-31', revenue: 504200, netIncome: 113800, ebitdaal: 242600,
        source: { url: 'https://www.brvm.org/fr/node/1490757', publishedAt: '2026-04-17' } },
      { kind: 'h1', periodStart: '2026-01-01', periodEnd: '2026-06-30', revenue: 1049800, netIncome: 230000, ebitdaal: 510800,
        source: { url: 'https://www.brvm.org/fr/sonatel-sn-rapport-dactivites-1er-semestre-2026', publishedAt: '2026-07-25' } },
      { kind: 'nineMonths', periodStart: '2026-01-01', periodEnd: '2026-09-30', revenue: 1583000, netIncome: 354000, ebitdaal: 769000,
        source: { url: 'https://www.brvm.org/fr/node/1568557', publishedAt: '2026-10-29' } }
    ],
    dividends: [
      { year: 2023, gross: 1750, net: 1575, exDate: '2024-05-15', paymentDate: '2024-05-17', status: 'paymentNotice', grossSource: dividendGross,
        source: { url: 'https://www.brvm.org/fr/sonatel-sn-paiement-de-dividendes-exercice-2023', publishedAt: '2024-04-26' } },
      { year: 2024, gross: 1839, net: 1655, exDate: '2025-05-20', paymentDate: '2025-05-22', status: 'paymentNotice', grossSource: dividendGross,
        source: { url: 'https://www.brvm.org/fr/node/1210114', publishedAt: '2025-04-18' } },
      { year: 2025, gross: 1933, net: 1740, exDate: '2026-05-22', paymentDate: '2026-05-26', status: 'paymentNotice', grossSource: dividendGross,
        source: { url: 'https://www.brvm.org/fr/node/1493193', publishedAt: '2026-04-23' } }
    ]
  }
};

export function companyFinancialData(symbol: string) {
  return Object.hasOwn(financialsBySymbol, symbol) ? financialsBySymbol[symbol] : undefined;
}
