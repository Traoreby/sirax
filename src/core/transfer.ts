import { currencyDigits, decimal, majorUnits, minorUnits } from './money';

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
export type TransferSelection = CorridorKey & { amount: number };
export type TransferDraft = {
  from: MarketCode | '';
  to: MarketCode | '';
  send: string;
  receive: string;
  amount: string;
};

export type Estimate = {
  amount: number;
  rate: number;
  fee: number;
  commission: number;
  received: number;
  total: number;
};

export type EstimateResult =
  | { status: 'available'; quote: Estimate }
  | { status: 'same-country' | 'unavailable' };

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
  const country = isMarketCode(value) ? value : '';
  const currency = country ? markets[country].currency : '';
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

const marketCurrencies = Object.values(markets).map(market => market.currency);

export function transferCurrencies(records: readonly Corridor[]) {
  return [...new Set([
    ...marketCurrencies,
    ...approvedCorridors(records).flatMap(item => [item.send, item.receive])
  ])].sort();
}

export function estimate(records: readonly Corridor[], selection: TransferSelection): EstimateResult {
  const { from, to, send, receive, amount } = selection;
  if (from === to) return { status: 'same-country' };
  if (!Number.isFinite(amount) || amount <= 0) return { status: 'unavailable' };
  const corridor = approvedCorridors(records).find(item =>
    item.from === from && item.to === to && item.send === send && item.receive === receive);
  if (!corridor) return { status: 'unavailable' };

  const { rate, fee, commission } = corridor;
  const sendDigits = currencyDigits(send);
  const receiveDigits = currencyDigits(receive);
  const sent = minorUnits(decimal(amount), sendDigits, false);
  if (sent === null || sent <= 0n) return { status: 'unavailable' };
  const rateDecimal = decimal(rate);
  // Rates are applied to the principal. Each charge and the payout is rounded half-up in its own currency.
  const feeMinor = minorUnits(decimal(fee), sendDigits, true);
  const commissionMinor = minorUnits(decimal(commission), sendDigits, true);
  const receivedMinor = minorUnits({ units: sent * rateDecimal.units, places: sendDigits + rateDecimal.places }, receiveDigits, true);
  const roundedFee = majorUnits(feeMinor, sendDigits);
  const roundedCommission = majorUnits(commissionMinor, sendDigits);
  const received = majorUnits(receivedMinor, receiveDigits);
  const total = majorUnits(sent + feeMinor + commissionMinor, sendDigits);
  if (roundedFee === null || roundedCommission === null || received === null || total === null) return { status: 'unavailable' };
  return { status: 'available', quote: { amount, rate, fee: roundedFee, commission: roundedCommission, received, total } };
}

type AmountError = 'amountInvalid' | 'amountPrecision' | 'amountRange';
export type TransferErrors = Partial<Record<keyof TransferDraft, AmountError | 'required'>>;

export function validateTransfer(draft: TransferDraft, currencies?: readonly string[]):
  { errors: TransferErrors; selection: TransferSelection | null } {
  const errors: TransferErrors = {};
  if (!isMarketCode(draft.from)) errors.from = 'required';
  if (!isMarketCode(draft.to)) errors.to = 'required';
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
