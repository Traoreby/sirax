import type { PublicInquiry } from './services';

export const inquiryLimits = { name: 100, email: 254, subject: 150, message: 2000 } as const;
type InquiryField = keyof typeof inquiryLimits;
export type InquiryErrors = Partial<Record<InquiryField, 'required' | 'emailInvalid' | 'tooLong'>>;

export function validateInquiry(kind: PublicInquiry['kind'], input: Record<InquiryField, string>):
  { errors: InquiryErrors; inquiry: PublicInquiry | null } {
  const { name, email, subject, message } = {
    name: input.name.trim(), email: input.email.trim(), subject: input.subject.trim(), message: input.message.trim()
  };
  const values = kind === 'contact' ? { name, email, message, subject } : { name, email, message };
  const errors: InquiryErrors = {};
  for (const field of Object.keys(values) as InquiryField[]) {
    const value = values[field] ?? '';
    if (!value) errors[field] = 'required';
    else if (value.length > inquiryLimits[field]) errors[field] = 'tooLong';
  }
  const [local, domain] = email.split('@');
  if (!errors.email && (!/^[a-z\d.!#$%&'*+/=?^_{|}~\x60-]+@(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(email) ||
    local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..') || !domain)) {
    errors.email = 'emailInvalid';
  }
  return { errors, inquiry: Object.keys(errors).length ? null :
    kind === 'contact' ? { kind, name, email, subject, message } : { kind, name, email, message } };
}
