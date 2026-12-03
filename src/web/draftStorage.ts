import { amountInputLength, isRequestPurpose, isTransferCountry } from '../core/transfer';
import type { RequestPurpose, TransferDraft } from '../core/transfer';

const key = 'sirax.transfer-draft.v1';
const purposeKey = 'sirax.transfer-purpose.v1';
const submissionKey = 'sirax.transfer-submission.v1';

function currency(value: unknown) {
  return typeof value === 'string' && /^[A-Z]{3}$/.test(value) ? value : '';
}

function amount(value: unknown) {
  if (typeof value !== 'string') return '';
  const input = value.trim();
  return input.length <= amountInputLength && /^\d*(?:[.,]\d*)?$/.test(input) ? input : '';
}

export function readDraft(): TransferDraft | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (typeof value !== 'object' || value === null) return null;
    const draft = value as Record<string, unknown>;
    return {
      from: isTransferCountry(draft.from) ? draft.from : '',
      to: isTransferCountry(draft.to) ? draft.to : '',
      send: currency(draft.send),
      receive: currency(draft.receive),
      amount: amount(draft.amount)
    };
  } catch {
    return null;
  }
}

export function saveDraft(draft: TransferDraft) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ ...draft, send: currency(draft.send), receive: currency(draft.receive), amount: amount(draft.amount) }));
    return true;
  } catch {
    return false;
  }
}

function signature(draft: TransferDraft) {
  return [draft.from, draft.to, currency(draft.send), currency(draft.receive), amount(draft.amount)].join(':');
}

export function readPurpose(draft: TransferDraft | null): RequestPurpose | '' {
  if (!draft) return '';
  try {
    const saved = JSON.parse(sessionStorage.getItem(purposeKey) ?? 'null') as { purpose?: unknown; signature?: unknown } | null;
    return saved?.signature === signature(draft) && isRequestPurpose(saved.purpose) ? saved.purpose : '';
  } catch {
    return '';
  }
}

export function savePurpose(draft: TransferDraft, purpose: RequestPurpose) {
  try {
    sessionStorage.setItem(purposeKey, JSON.stringify({ signature: signature(draft), purpose }));
    return true;
  } catch {
    return false;
  }
}

export function transferSubmissionId(draft: TransferDraft, purpose: RequestPurpose, locale: string): string {
  const key = JSON.stringify([signature(draft), purpose, locale]);
  const id = crypto.randomUUID();
  try {
    const saved = JSON.parse(sessionStorage.getItem(submissionKey) ?? 'null') as { key?: unknown; id?: unknown } | null;
    if (saved?.key === key && typeof saved.id === 'string') return saved.id;
    sessionStorage.setItem(submissionKey, JSON.stringify({ key, id }));
  } catch { /* The caller can still use the current in-memory identifier. */ }
  return id;
}
