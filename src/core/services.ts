import { estimate } from './transfer';
import type { Corridor, EstimateResult, TariffCorridor, TransferSelection } from './transfer';

export type PublicInquiry = {
  name: string;
  email: string;
  message: string;
} & ({ kind: 'contact'; subject: string } | { kind: 'consultation' });

export type InquiryResult = { status: 'sent' | 'unavailable' };

// The web and native clients can supply their own transport behind these contracts.
export interface PublicServices {
  readonly inquiryAvailable?: boolean;
  getEstimate(selection: TransferSelection): Promise<EstimateResult>;
  submitInquiry(inquiry: PublicInquiry): Promise<InquiryResult>;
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
