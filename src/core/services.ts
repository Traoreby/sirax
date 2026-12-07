import { estimate } from './transfer';
import type { Corridor, EstimateResult, TariffCorridor, TransferSelection } from './transfer';
import type { WalletServices } from './wallet';
import type { MarketServices } from './market';

export type PublicInquiry = {
  name: string;
  email: string;
  message: string;
} & ({ kind: 'contact'; subject: string } | { kind: 'consultation' });

export type InquiryResult = { status: 'sent'; id: string } | { status: 'unavailable' | 'rate_limited' };
export type RequestLocale = 'fr' | 'en';

export type TransferSubmission = {
  from: string; to: string; send: string; receive: string; amount: string;
  purpose: import('./transfer').RequestPurpose;
};

export type TransferReceipt = {
  id: string;
  status: 'pending_review' | 'under_review' | 'closed';
  notification: 'pending' | 'sent' | 'failed' | null;
};

export interface ProfileServices {
  read(): Promise<{ email: string | null; fullName: string | null; contact: string | null }>;
  changePassword(currentPassword: string, password: string): Promise<void>;
  onAccountChanged(callback: () => void): () => void;
}

export type TotpFactor = { id: string; name?: string };
export type AccountFactorState = { totp: TotpFactor[]; otherVerified: boolean };
export type TotpRemoval = { status: 'verification_required' } | { status: 'removed'; factors: AccountFactorState };
export interface AccountSecurityServices {
  factors(): Promise<AccountFactorState>;
  pending(): Promise<TotpFactor[]>;
  enroll(): Promise<{ id: string; qrCode: string; secret: string }>;
  verify(id: string, code: string): Promise<void>;
  cancel(id: string): Promise<void>;
  remove(id: string, code?: string): Promise<TotpRemoval>;
}

export interface AccountServices {
  readonly profile?: ProfileServices;
  readonly security?: AccountSecurityServices;
  canOpenBrvmAdmin?(): Promise<boolean>;
  signedIn(): Promise<boolean>;
  signInWithPassword(email: string, password: string): Promise<void>;
  registerWithPassword(email: string, password: string, redirectTo: string, fullName: string): Promise<boolean>;
  resendConfirmation(email: string, redirectTo: string): Promise<void>;
  sendPasswordReset(email: string, redirectTo: string): Promise<void>;
  recoveryPending(): Promise<boolean>;
  resetPassword(password: string): Promise<void>;
  signOut(): Promise<void>;
  submitTransfer(transfer: TransferSubmission, locale: RequestLocale, id: string): Promise<string>;
  readTransfer(id: string): Promise<TransferReceipt>;
}

// The web and native clients can supply their own transport behind these contracts.
export interface PublicServices {
  readonly inquiryAvailable?: boolean;
  readonly account?: AccountServices;
  readonly wallet?: WalletServices;
  readonly market?: MarketServices;
  getEstimate(selection: TransferSelection): Promise<EstimateResult>;
  submitInquiry(inquiry: PublicInquiry, locale?: RequestLocale, id?: string): Promise<InquiryResult>;
}

export function createPreviewServices(records: readonly Corridor[], tariffs: readonly TariffCorridor[] = []): PublicServices {
  return {
    inquiryAvailable: false,
    async getEstimate(selection) {
      return estimate(records, selection, tariffs);
    },
    async submitInquiry() {
      return { status: 'unavailable' };
    }
  };
}
