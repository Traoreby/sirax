import type { ListedEquityPosition } from './walletPositions';

export const minimumInitialCapital = 100_000n;

export function walletAmount(value: unknown, initial = false): string | null {
  if (typeof value !== 'string' || !/^[0-9]+$/.test(value)) return null;
  const amount = BigInt(value);
  return amount >= (initial ? minimumInitialCapital : 1n) ? amount.toString() : null;
}

export type WalletOperation = {
  id: string;
  kind: 'initial' | 'deposit';
  amount: string;
  before: string;
  after: string;
  at: string;
};

export type WalletSnapshot = {
  initialCapital: string;
  deposits: string;
  balance: string;
  // Omitted until the read service can return a complete list of open positions.
  listedEquities?: ListedEquityPosition[];
  operations: WalletOperation[];
  next: string | null;
} | null;

export interface WalletServices {
  onAccountChanged(callback: () => void): () => void;
  read(after?: string): Promise<WalletSnapshot>;
  fund(action: 'create' | 'deposit', id: string, amount: string): Promise<WalletSnapshot>;
}

export function walletNetContributions(wallet: NonNullable<WalletSnapshot>): string {
  return (BigInt(wallet.initialCapital) + BigInt(wallet.deposits)).toString();
}
