export type ListedEquityPosition = {
  symbol: string;
  name: string;
  quantity: string;
  // Remaining acquisition cost from the server ledger, after sales and including applicable fees.
  remainingCostXof: string;
  // Only a close from an authorized feed belongs in this field.
  close: { amountXof: string; date: string } | null;
};

function roundDivision(numerator: bigint, denominator: bigint): bigint {
  const absolute = numerator < 0n ? -numerator : numerator;
  const rounded = (absolute * 2n + denominator) / (denominator * 2n);
  return numerator < 0n ? -rounded : rounded;
}

export function listedEquityValuation(holdings: readonly ListedEquityPosition[]) {
  let cost = 0n;
  let pricedValue = 0n;
  let hasMissingClose = false;
  const positions = holdings.filter(position => BigInt(position.quantity) > 0n).map(position => {
    const quantity = BigInt(position.quantity);
    const remainingCost = BigInt(position.remainingCostXof);
    const value = position.close ? BigInt(position.close.amountXof) * quantity : null;
    cost += remainingCost;
    pricedValue += value ?? 0n;
    hasMissingClose ||= value === null;
    return { ...position, value, averageCost: roundDivision(remainingCost, quantity) };
  });
  const value = hasMissingClose ? null : pricedValue;
  const gain = value === null ? null : value - cost;
  const changeBasisPoints = gain === null || cost === 0n ? null : roundDivision(gain * 10_000n, cost);
  return { positions, cost, value, gain, changeBasisPoints };
}
