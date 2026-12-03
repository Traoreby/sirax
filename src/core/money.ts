type Decimal = { units: bigint; places: number };

export function currencyDigits(currency: string): number {
  return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
}

export function decimal(value: string | number): Decimal {
  const [mantissa, exponent = '0'] = String(value).toLowerCase().split('e');
  const [integer, fraction = ''] = mantissa.split('.');
  return { units: BigInt(integer + fraction), places: fraction.length - Number(exponent) };
}

const ten = (power: number) => 10n ** BigInt(power);

export function minorUnits(value: Decimal, digits: number, round: true): bigint;
export function minorUnits(value: Decimal, digits: number, round: false): bigint | null;
export function minorUnits(value: Decimal, digits: number, round: boolean): bigint | null {
  const shift = digits - value.places;
  if (shift >= 0) return value.units * ten(shift);
  const divisor = ten(-shift);
  if (!round && value.units % divisor !== 0n) return null;
  return (value.units + (round ? divisor / 2n : 0n)) / divisor;
}

export function majorUnits(value: bigint, digits: number): number | null {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  const amount = Number(value) / 10 ** digits;
  return minorUnits(decimal(amount), digits, false) === value ? amount : null;
}

export function applyBasisPoints(minor: bigint, basisPoints: number): bigint {
  return minorUnits({ units: minor * BigInt(basisPoints), places: 4 }, 0, true);
}
