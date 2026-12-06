export const historyRanges = ['1m', '3m', '6m', '1y', '3y', 'all'] as const;
export type HistoryRange = typeof historyRanges[number];

export interface HistoricalQuote {
  date: string;
  close: number;
  high?: number;
  low?: number;
  volume?: number;
}

export interface ApprovedMarketHistory {
  symbol: string;
  source: { name: string; url: string; permissionReference: string };
  priceBasis: 'raw' | 'split-adjusted';
  // The provider must attest to uninterrupted trading-session coverage from this date.
  completeFrom?: string;
  quotes: readonly HistoricalQuote[];
}

export interface ShareSplit { date: string; ratio: number }
export type HistoryPoint = HistoricalQuote & { publishedClose?: number };

const dayMs = 86_400_000;
const months = { '1m': 1, '3m': 3, '6m': 6, '1y': 12, '3y': 36 } as const;

function dateKey(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function positive(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value > 0;
}

export function prepareMarketHistory(history: ApprovedMarketHistory, splits: readonly ShareSplit[]): HistoryPoint[] {
  if (!history.source.permissionReference.trim() || !history.source.url.startsWith('https://')) return [];
  const ordered = [...history.quotes].sort((a, b) => a.date.localeCompare(b.date));
  const newest = ordered[ordered.length - 1]?.date ?? '';
  const dates = new Set(ordered.map(quote => quote.date));
  if (dates.size !== ordered.length || ordered.some(quote => !dateKey(quote.date) || !positive(quote.close))) return [];

  return ordered.map(quote => {
    const divisor = history.priceBasis === 'raw' ? splits.reduce((factor, split) =>
      quote.date < split.date && split.date <= newest && positive(split.ratio) ? factor * split.ratio : factor, 1) : 1;
    return {
      date: quote.date,
      close: quote.close / divisor,
      high: positive(quote.high) ? quote.high / divisor : undefined,
      low: positive(quote.low) ? quote.low / divisor : undefined,
      volume: quote.volume !== undefined && Number.isSafeInteger(quote.volume) && quote.volume >= 0 ? quote.volume : undefined,
      publishedClose: divisor === 1 ? undefined : quote.close
    };
  });
}

function rangeStart(end: string, range: Exclude<HistoryRange, 'all'>) {
  const date = new Date(end + 'T00:00:00Z');
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() - months[range]);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date.toISOString().slice(0, 10);
}

export function historyWindow(points: readonly HistoryPoint[], range: HistoryRange) {
  const end = points[points.length - 1]?.date;
  if (!end || range === 'all') return points;
  const start = rangeStart(end, range);
  return points.filter(point => point.date >= start);
}

export function historyStatistics(points: readonly HistoryPoint[], completeFrom?: string) {
  const last = points[points.length - 1];
  const returns = (['1m', '3m', '6m', '1y'] as const).map(range => {
    if (!last || !completeFrom || !dateKey(completeFrom)) return undefined;
    const start = rangeStart(last.date, range);
    if (completeFrom > start) return undefined;
    let baseline: HistoryPoint | undefined;
    for (const point of points) {
      if (point.date > start) break;
      if (point.date >= completeFrom) baseline = point;
    }
    return baseline ? (last.close - baseline.close) / baseline.close : undefined;
  });
  const start52 = last && new Date(Date.parse(last.date) - 364 * dayMs).toISOString().slice(0, 10);
  const sessions = start52 && completeFrom && dateKey(completeFrom) && completeFrom <= start52 && points[0]?.date <= start52
    ? points.filter(point => point.date >= start52) : [];
  const highs = sessions.map(point => point.high);
  const lows = sessions.map(point => point.low);
  const volumes = sessions.map(point => point.volume);
  return [
    ...returns,
    highs.length && highs.every(positive) ? Math.max(...highs) : undefined,
    lows.length && lows.every(positive) ? Math.min(...lows) : undefined,
    volumes.length && volumes.every(value => value !== undefined) ? volumes.reduce((sum, value) => sum + value, 0) / volumes.length : undefined
  ];
}
