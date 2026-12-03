import { countriesByZone, defaultTransferCurrencies } from '../config/transferGeography';
import type { TransferZone } from '../config/transferGeography';
import { applyBasisPoints, currencyDigits, decimal, majorUnits, minorUnits } from './money';

export const markets = {
  BJ: { fr: 'Bénin', en: 'Benin', currency: 'XOF' },
  BF: { fr: 'Burkina Faso', en: 'Burkina Faso', currency: 'XOF' },
  CI: { fr: 'Côte d’Ivoire', en: 'Côte d’Ivoire', currency: 'XOF' },
  GW: { fr: 'Guinée-Bissau', en: 'Guinea-Bissau', currency: 'XOF' },
  ML: { fr: 'Mali', en: 'Mali', currency: 'XOF' },
  NE: { fr: 'Niger', en: 'Niger', currency: 'XOF' },
  SN: { fr: 'Sénégal', en: 'Senegal', currency: 'XOF' },
  TG: { fr: 'Togo', en: 'Togo', currency: 'XOF' },
  IN: { fr: 'Inde', en: 'India', currency: 'INR' },
  ID: { fr: 'Indonésie', en: 'Indonesia', currency: 'IDR' },
  CN: { fr: 'Chine', en: 'China', currency: 'CNY' }
} as const;

export type MarketCode = keyof typeof markets;
export type CorridorKey = { from: MarketCode; to: MarketCode; send: string; receive: string };
export type Corridor = CorridorKey & { approved: boolean; rate: number; fee: number; commission: number };
type TransferRoute = { from: string; to: string; send: string; receive: string };
export type TransferSelection = TransferRoute & { amount: number };
type ApprovedValue<T> = { approved: boolean; value: T };

export type TariffPair = TransferRoute & {
  exchangeRate?: ApprovedValue<number>;
  commissionRule?: ApprovedValue<(amountMinor: bigint) => number | undefined>;
  extraFee?: ApprovedValue<number>;
};

export type TariffCorridor = {
  fromZone: TransferZone;
  toZone: TransferZone;
  minBasisPoints: number;
  maxBasisPoints?: number;
  active: boolean;
  pairs: readonly TariffPair[];
};

export type TransferDraft = {
  from: string;
  to: string;
  send: string;
  receive: string;
  amount: string;
};

export type Estimate = {
  amount: number;
  rate: number;
  fee: number | null;
  commission: number;
  commissionBasisPoints?: number;
  received: number;
  total: number;
};

export type UnavailableReason = 'corridor-not-configured' | 'corridor-inactive' |
  'pair-not-configured' | 'exchange-rate-pending' | 'commission-pending';

export type EstimateResult =
  | { status: 'available'; quote: Estimate }
  | { status: 'same-country' }
  | { status: 'unavailable'; reason?: UnavailableReason };

const countryZones = new Map<string, TransferZone>();
for (const [zone, countries] of Object.entries(countriesByZone) as [TransferZone, readonly string[]][]) {
  for (const country of countries) countryZones.set(country, zone);
}

export const transferCountries = [...countryZones.keys()];

export function transferZone(country: string): TransferZone | undefined {
  return countryZones.get(country);
}

export function isTransferCountry(country: unknown): country is string {
  return typeof country === 'string' && countryZones.has(country);
}

export function findTariff(tariffs: readonly TariffCorridor[], from: string, to: string) {
  const fromZone = transferZone(from);
  const toZone = transferZone(to);
  return tariffs.find(tariff => tariff.fromZone === fromZone && tariff.toZone === toZone);
}

export const emptyDraft: Readonly<TransferDraft> = {
  from: '', to: '', send: '', receive: '', amount: ''
};
export const amountInputLength = 32;
export const requestPurposes = ['personal', 'studies', 'business', 'other'] as const;
export type RequestPurpose = typeof requestPurposes[number];

export function isRequestPurpose(value: unknown): value is RequestPurpose {
  return requestPurposes.some(purpose => purpose === value);
}

export function isMarketCode(code: unknown): code is MarketCode {
  return typeof code === 'string' && Object.prototype.hasOwnProperty.call(markets, code);
}

export function updateDraft(draft: TransferDraft, field: keyof TransferDraft, value: string): TransferDraft {
  if (field !== 'from' && field !== 'to') return { ...draft, [field]: value };
  const country = isTransferCountry(value) ? value : '';
  const currency = defaultTransferCurrencies[country] ?? '';
  return field === 'from' ? { ...draft, from: country, send: currency } : { ...draft, to: country, receive: currency };
}

export function approvedCorridors(records: readonly Corridor[]) {
  return records.filter(item => item.approved === true && item.from !== item.to &&
    isMarketCode(item.from) && isMarketCode(item.to) &&
    /^[A-Z]{3}$/.test(item.send) && /^[A-Z]{3}$/.test(item.receive) &&
    Number.isFinite(item.rate) && item.rate > 0 &&
    Number.isFinite(item.fee) && item.fee >= 0 &&
    Number.isFinite(item.commission) && item.commission >= 0);
}

export function transferCurrencies(records: readonly Corridor[], tariffs: readonly TariffCorridor[] = []) {
  return [...new Set([
    ...Object.values(defaultTransferCurrencies),
    ...approvedCorridors(records).flatMap(item => [item.send, item.receive]),
    ...tariffs.flatMap(tariff => tariff.pairs.flatMap(pair => [pair.send, pair.receive]))
  ])].filter((code): code is string => typeof code === 'string' && /^[A-Z]{3}$/.test(code)).sort();
}

function matchesRoute(pair: TransferRoute, { from, to, send, receive }: TransferRoute): boolean {
  return pair.from === from && pair.to === to && pair.send === send && pair.receive === receive;
}

function tariffQuote(tariff: TariffCorridor, selection: TransferSelection, sent: bigint): EstimateResult {
  if (!tariff.active) return { status: 'unavailable', reason: 'corridor-inactive' };
  const pair = tariff.pairs.find(item => matchesRoute(item, selection));
  if (!pair) return { status: 'unavailable', reason: 'pair-not-configured' };
  const rate = pair.exchangeRate;
  if (!rate?.approved || !Number.isFinite(rate.value) || rate.value <= 0) {
    return { status: 'unavailable', reason: 'exchange-rate-pending' };
  }

  const maximum = tariff.maxBasisPoints ?? tariff.minBasisPoints;
  if (!Number.isSafeInteger(tariff.minBasisPoints) || !Number.isSafeInteger(maximum) || tariff.minBasisPoints < 0 ||
    maximum < tariff.minBasisPoints) return { status: 'unavailable', reason: 'commission-pending' };
  const basisPoints = maximum === tariff.minBasisPoints ? tariff.minBasisPoints
    : pair.commissionRule?.approved ? pair.commissionRule.value(sent) : undefined;
  if (basisPoints === undefined || !Number.isSafeInteger(basisPoints) ||
    basisPoints < tariff.minBasisPoints || basisPoints > maximum) {
    return { status: 'unavailable', reason: 'commission-pending' };
  }
  const fee = pair.extraFee;
  if (fee?.approved && (!Number.isFinite(fee.value) || fee.value < 0)) return { status: 'unavailable' };
  return calculateQuote(selection, sent, rate.value, applyBasisPoints(sent, basisPoints),
    fee?.approved ? fee.value : null, basisPoints);
}

export function estimate(records: readonly Corridor[], selection: TransferSelection,
  tariffs: readonly TariffCorridor[] = []): EstimateResult {
  const { from, to, send, receive, amount } = selection;
  if (from === to) return { status: 'same-country' };
  if (!isTransferCountry(from) || !isTransferCountry(to) || !/^[A-Z]{3}$/.test(send) ||
    !/^[A-Z]{3}$/.test(receive) || !Number.isFinite(amount) || amount <= 0) return { status: 'unavailable' };
  const sendDigits = currencyDigits(send);
  const sent = minorUnits(decimal(amount), sendDigits, false);
  if (sent === null || sent <= 0n || majorUnits(sent, sendDigits) !== amount) return { status: 'unavailable' };
  const tariff = findTariff(tariffs, from, to);
  if (tariff) return tariffQuote(tariff, selection, sent);

  const corridor = approvedCorridors(records).find(item => matchesRoute(item, selection));
  if (!corridor && tariffs.length) return { status: 'unavailable', reason: 'corridor-not-configured' };
  if (!corridor) return { status: 'unavailable' };
  return calculateQuote(selection, sent, corridor.rate,
    minorUnits(decimal(corridor.commission), sendDigits, true), corridor.fee);
}

function calculateQuote({ send, receive, amount }: TransferSelection, sent: bigint, rate: number,
  commissionMinor: bigint, fee: number | null, commissionBasisPoints?: number): EstimateResult {
  const sendDigits = currencyDigits(send);
  const receiveDigits = currencyDigits(receive);
  const rateDecimal = decimal(rate);
  // Rates are applied to the principal. Each charge and the payout is rounded half-up in its own currency.
  const feeMinor = fee === null ? 0n : minorUnits(decimal(fee), sendDigits, true);
  const receivedMinor = minorUnits({ units: sent * rateDecimal.units, places: sendDigits + rateDecimal.places }, receiveDigits, true);
  const roundedFee = majorUnits(feeMinor, sendDigits);
  const roundedCommission = majorUnits(commissionMinor, sendDigits);
  const received = majorUnits(receivedMinor, receiveDigits);
  const total = majorUnits(sent + feeMinor + commissionMinor, sendDigits);
  if (roundedFee === null || roundedCommission === null || received === null || total === null) return { status: 'unavailable' };
  return { status: 'available', quote: { amount, rate, fee: fee === null ? null : roundedFee,
    commission: roundedCommission, received, total,
    ...(commissionBasisPoints === undefined ? {} : { commissionBasisPoints }) } };
}

type AmountError = 'amountInvalid' | 'amountPrecision' | 'amountRange';
export type TransferErrors = Partial<Record<keyof TransferDraft, AmountError | 'required'>>;

export function validateTransfer(draft: TransferDraft, currencies?: readonly string[]):
  { errors: TransferErrors; selection: TransferSelection | null } {
  const errors: TransferErrors = {};
  if (!isTransferCountry(draft.from)) errors.from = 'required';
  if (!isTransferCountry(draft.to)) errors.to = 'required';
  for (const field of ['send', 'receive'] as const) {
    if (!/^[A-Z]{3}$/.test(draft[field]) || (currencies && !currencies.includes(draft[field]))) errors[field] = 'required';
  }
  const value = draft.amount.trim();
  let amount: number | null = null;
  if (!value) errors.amount = 'required';
  else if (value.length > amountInputLength || !/^\d+(?:[.,]\d+)?$/.test(value)) errors.amount = 'amountInvalid';
  else {
    const exact = decimal(value.replace(',', '.'));
    if (exact.units === 0n) errors.amount = 'amountInvalid';
    else if (!errors.send) {
      const digits = currencyDigits(draft.send);
      const minor = minorUnits(exact, digits, false);
      if (minor === null) errors.amount = 'amountPrecision';
      else {
        amount = majorUnits(minor, digits);
        if (amount === null) errors.amount = 'amountRange';
      }
    }
  }
  const { from, to, send, receive } = draft;
  return { errors, selection: Object.keys(errors).length === 0 && from && to && amount !== null
    ? { from, to, send, receive, amount } : null };
}

export function toSelection(draft: TransferDraft): TransferSelection | null {
  return validateTransfer(draft).selection;
}
