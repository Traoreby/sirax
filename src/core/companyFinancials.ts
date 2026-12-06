export interface FinancialSource {
  url: string;
  publishedAt?: string;
}

// Accounting amounts are in millions of XOF, except earnings per share in XOF.
export interface FinancialYear {
  year: number;
  periodEnd: string;
  source: FinancialSource;
  release?: FinancialSource;
  revenue?: number;
  operatingIncome?: number;
  netIncome?: number;
  taxExpense?: number;
  ebitdaal?: number;
  capex?: number;
  eps?: number;
  assets?: number;
  nonCurrentAssets?: number;
  currentAssets?: number;
  fixedAssets?: number;
  equity?: number;
  shortDebt?: number;
  longDebt?: number;
  currentLiabilities?: number;
  cash?: number;
  operatingCashFlow?: number;
}

export interface InterimFinancials {
  kind: 'q1' | 'h1' | 'nineMonths' | 'q3';
  periodStart: string;
  periodEnd: string;
  source: FinancialSource;
  revenue?: number;
  netIncome?: number;
  ebitdaal?: number;
}

export interface DividendRecord {
  year: number;
  gross?: number;
  net?: number;
  exDate?: string;
  paymentDate?: string;
  status: 'announced' | 'approved' | 'paymentNotice' | 'paid';
  source: FinancialSource;
  grossSource?: FinancialSource;
}

export interface CompanyFinancialData {
  annual: readonly FinancialYear[];
  openingBalance?: { year: number; assets: number; equity: number; source: FinancialSource };
  interim: readonly InterimFinancials[];
  dividends: readonly DividendRecord[];
  historicalShareBasis?: boolean;
}

function ratio(numerator: number | undefined, denominator: number | undefined) {
  return numerator !== undefined && denominator !== undefined && denominator > 0 ? numerator / denominator : undefined;
}

function average(opening: number | undefined, closing: number | undefined) {
  return opening !== undefined && closing !== undefined ? (opening + closing) / 2 : undefined;
}

export function financialMetrics(year: FinancialYear, opening?: { year: number; assets?: number; equity?: number }) {
  const comparableOpening = opening?.year === year.year - 1 ? opening : undefined;
  const debt = year.shortDebt !== undefined && year.longDebt !== undefined ? year.shortDebt + year.longDebt : undefined;
  return {
    beforeTax: year.netIncome !== undefined && year.taxExpense !== undefined ? year.netIncome + year.taxExpense : undefined,
    debt,
    netDebt: debt !== undefined && year.cash !== undefined ? debt - year.cash : undefined,
    netMargin: ratio(year.netIncome, year.revenue),
    operatingMargin: ratio(year.operatingIncome, year.revenue),
    roe: ratio(year.netIncome, average(comparableOpening?.equity, year.equity)),
    roa: ratio(year.netIncome, average(comparableOpening?.assets, year.assets)),
    gearing: ratio(debt, year.equity),
    liquidity: ratio(year.currentAssets, year.currentLiabilities)
  };
}
