export const tickMs = 5 * 60_000;
const dayMs = 86_400_000;
const openAt = 9 * 60;
const closeAt = 15 * 60;
export const tickCount = (closeAt - openAt) / 5;

export const simulationConfig = {
  seed: 'sirax-pedagogy-v1',
  volatilityBps: 100,
  limitBps: 800
} as const;

export function sessionDate(at: number) {
  return new Date(at).toISOString().slice(0, 10);
}

export function isTradingDay(at: number) {
  const weekday = new Date(at).getUTCDay();
  return weekday >= 1 && weekday <= 5;
}

function minutes(at: number) {
  return Math.floor((at % dayMs) / 60_000);
}

export function marketOpen(at: number) {
  return isTradingDay(at) && minutes(at) >= openAt && minutes(at) < closeAt;
}

export function marketOpenOn(at: number, direction: 1 | -1) {
  let day = Math.floor(at / dayMs) * dayMs;
  while (!isTradingDay(day)) day += direction * dayMs;
  return day + openAt * 60_000;
}

export function nextMarketTime(at: number, step = tickMs) {
  const next = at + step;
  if (marketOpen(next) || (marketOpen(at) && minutes(next) === closeAt)) return next;
  const todayOpen = marketOpenOn(at, 1);
  return todayOpen > at ? todayOpen : marketOpenOn(at + dayMs, 1);
}

export interface SimulatedQuote {
  symbol: string;
  price: number;
  liquidity: number;
}

export interface SimulationTick {
  at: number;
  compositeCents: number;
  quotes: SimulatedQuote[];
}

export interface SimulationState {
  date: string | null;
  quotes: SimulatedQuote[];
  previousClose: Record<string, number>;
  compositeCents: number;
  previousCompositeCents: number;
  universeVersion?: number;
  inactivePrices?: Record<string, number>;
}

export function startSimulation(symbols: readonly string[]): SimulationState {
  return {
    date: null,
    quotes: [...new Set(symbols)].sort().map((symbol, index) => ({ symbol, price: 1800 + index * 125, liquidity: 0 })),
    previousClose: {},
    compositeCents: 10_000,
    previousCompositeCents: 10_000
  };
}

export function reconcileSimulationUniverse(state: SimulationState, symbols: readonly string[], seed: string): SimulationState {
  const existing = new Map(state.quotes.map(quote => [quote.symbol, quote]));
  if (symbols.length === existing.size && symbols.every(symbol => existing.has(symbol))) return state;
  if (!symbols.length || !symbols.includes('SNTS')) throw new Error('Sonatel must remain in the simulation.');
  const active = new Set(symbols);
  const inactivePrices = { ...state.inactivePrices };
  for (const quote of state.quotes) {
    if (!active.has(quote.symbol)) inactivePrices[quote.symbol] = quote.price;
  }
  const quotes = symbols.map(symbol => existing.get(symbol) ?? {
    symbol, price: inactivePrices[symbol] ?? (1000 + Math.floor(unit(seed + '|initial|' + symbol) * 7000)), liquidity: 0
  });
  for (const symbol of symbols) delete inactivePrices[symbol];
  return {
    ...state,
    universeVersion: (state.universeVersion ?? 1) + 1,
    inactivePrices,
    quotes
  };
}

function unit(seed: string) {
  let hash = 2166136261;
  for (const character of seed) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  return (hash >>> 0) / 0x100000000;
}

export function generateTick(state: SimulationState, at: number,
  config: { seed: string; volatilityBps: number; limitBps: number } = simulationConfig, slots = tickCount) {
  if (!marketOpen(at) || at % tickMs !== 0 || !state.quotes.length) throw new Error('Invalid simulation slot');
  const date = sessionDate(at);
  const opening = state.date !== date;
  const previousClose = opening
    ? Object.fromEntries(state.quotes.map(quote => [quote.symbol, quote.price])) : state.previousClose;
  const previousCompositeCents = opening ? state.compositeCents : state.previousCompositeCents;
  const common = (unit(config.seed + '|market|' + at) - 0.5) * 2;
  const quotes = state.quotes.map(({ symbol, price }) => {
    const key = config.seed + '|' + symbol + '|' + at;
    const local = (unit(key + '|local') - 0.5) * 2;
    const move = unit(key + '|flat') < 0.22 ? 0
      : (common * 0.58 + local * 0.42) * config.volatilityBps / Math.sqrt(slots);
    const baseline = previousClose[symbol];
    const floor = Math.max(1, Math.ceil(baseline * (10_000 - config.limitBps) / 10_000));
    const ceiling = Math.max(floor, Math.floor(baseline * (10_000 + config.limitBps) / 10_000));
    const nextPrice = Math.min(ceiling, Math.max(floor, Math.round(price * (1 + move / 10_000))));
    // Fixed volume for this instrument and slot. It is shared by every reader.
    const liquidity = unit(key + '|activity') < 0.08 ? 0
      : Math.round(35 + unit(key + '|volume') * 230 + Math.abs(nextPrice - price) * 55);
    return { symbol, price: nextPrice, liquidity };
  });
  const average = quotes.reduce((total, quote) => total + quote.price / previousClose[quote.symbol], 0) / quotes.length;
  const compositeCents = Math.max(1, Math.round(previousCompositeCents * average));
  return {
    tick: { at, quotes, compositeCents },
    state: { ...state, date, quotes, previousClose, compositeCents, previousCompositeCents }
  };
}

export function historyComplete(dates: readonly string[], sessions: number, through?: string) {
  if (dates.length < sessions || sessions < 2) return false;
  const selected = dates.slice(-sessions);
  if (through && selected[selected.length - 1] !== through) return false;
  let expected = Date.parse(selected[0] + 'T00:00:00Z');
  return selected.every(date => {
    const match = isTradingDay(expected) && sessionDate(expected) === date;
    do { expected += dayMs; } while (!isTradingDay(expected));
    return match;
  });
}
