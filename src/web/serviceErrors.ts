export class PublicServiceError extends Error {
  constructor(public status: number) { super('SIRAX request failed'); }
}

export class AccountError extends PublicServiceError {
  constructor(status: number, public code?: string, public retryAfterMs?: number) { super(status); }
}
