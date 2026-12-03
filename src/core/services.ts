import { estimate } from './transfer';
import type { Corridor, EstimateResult, TariffCorridor, TransferSelection } from './transfer';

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

export interface AccountServices {
  readonly returnedFromSignInLink?: boolean;
  signedIn(): Promise<boolean>;
  sendCode(email: string, createAccount: boolean, redirectTo: string): Promise<void>;
  verifyCode(email: string, code: string): Promise<void>;
  signOut(): Promise<void>;
  submitTransfer(transfer: TransferSubmission, locale: RequestLocale, id: string): Promise<string>;
  readTransfer(id: string): Promise<TransferReceipt>;
}

// The web and native clients can supply their own transport behind these contracts.
export interface PublicServices {
  readonly inquiryAvailable?: boolean;
  readonly account?: AccountServices;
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
