import type { Corridor, TariffCorridor } from '../core/transfer';

// Only add corridors whose operational status and pricing have been verified.
export const corridors: readonly Corridor[] = [];

// Official commission schedules. An approved country/currency pair and rate are required for an estimate.
export const tariffCorridors: readonly TariffCorridor[] = [
  { fromZone: 'uemoa', toZone: 'asia', minBasisPoints: 150, maxBasisPoints: 200, active: false, pairs: [] },
  { fromZone: 'restOfWorld', toZone: 'asia', minBasisPoints: 300, active: false, pairs: [] },
  { fromZone: 'asia', toZone: 'uemoa', minBasisPoints: 400, maxBasisPoints: 500, active: false, pairs: [] },
  { fromZone: 'asia', toZone: 'restOfWorld', minBasisPoints: 600, active: false, pairs: [] }
];
