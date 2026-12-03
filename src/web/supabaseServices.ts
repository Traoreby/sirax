import { createClient, FunctionsHttpError } from '@supabase/supabase-js';
import { publicSupabase } from '../config/publicSupabase';
import type { PublicServices, TransferReceipt } from '../core/services';
import { signInLinkAccessToken } from './authCallback';
import { parseRetryAfter } from './otpRetry';

export class PublicServiceError extends Error {
  constructor(public status: number) { super('SIRAX request failed'); }
}

export class OtpRateLimitError extends PublicServiceError {
  constructor(public code: string | undefined, public retryAfterMs: number | undefined) { super(429); }
}

export function createSupabaseServices(preview: PublicServices): PublicServices {
  let signInLinkToken = signInLinkAccessToken(window.location.hash);
  let returnedFromSignInLink = false;
  const retryByPath = new Map<string, number>();
  const client = createClient(publicSupabase.url, publicSupabase.key, {
    global: {
      async fetch(input, init) {
        const address = new URL(input instanceof Request ? input.url : String(input));
        const response = await fetch(input, init);
        if (address.origin === publicSupabase.url && ['/auth/v1/otp', '/auth/v1/verify'].includes(address.pathname)) {
          const retry = response.status === 429 ? parseRetryAfter(response.headers.get('Retry-After')) : undefined;
          if (retry === undefined) retryByPath.delete(address.pathname);
          else retryByPath.set(address.pathname, retry);
        }
        return response;
      }
    }
  });

  async function invoke<T>(functionName: string, body: object): Promise<T> {
    const { data, error } = await client.functions.invoke<T>(functionName, { body });
    if (error instanceof FunctionsHttpError) throw new PublicServiceError(error.context.status);
    if (error || !data) throw new PublicServiceError(503);
    return data;
  }

  return {
    ...preview,
    inquiryAvailable: true,
    async submitInquiry(inquiry, locale = 'fr', id = crypto.randomUUID()) {
      try {
        const result = await invoke<{ id: string }>('submit-inquiry', { ...inquiry, locale, id });
        if (result.id !== id) throw new PublicServiceError(503);
        return { status: 'sent', id: result.id };
      } catch (error) {
        if (error instanceof PublicServiceError && error.status === 429) return { status: 'rate_limited' };
        throw error;
      }
    },
    account: {
      get returnedFromSignInLink() { return returnedFromSignInLink; },
      async signedIn() {
        const { data, error } = await client.auth.getSession();
        if (error) throw new PublicServiceError(error.status ?? 503);
        if (signInLinkToken) {
          returnedFromSignInLink = data.session?.access_token === signInLinkToken;
          signInLinkToken = null;
        }
        return !!data.session?.user && !data.session.user.is_anonymous;
      },
      async sendCode(email, createAccount, redirectTo) {
        retryByPath.delete('/auth/v1/otp');
        const { error } = await client.auth.signInWithOtp({
          email, options: { shouldCreateUser: createAccount, emailRedirectTo: redirectTo }
        });
        if (error?.status === 429) throw new OtpRateLimitError(error.code, retryByPath.get('/auth/v1/otp'));
        if (error) throw new PublicServiceError(error.status ?? 503);
      },
      async verifyCode(email, token) {
        retryByPath.delete('/auth/v1/verify');
        const { data, error } = await client.auth.verifyOtp({ email, token, type: 'email' });
        if (error?.status === 429) throw new OtpRateLimitError(error.code, retryByPath.get('/auth/v1/verify'));
        if (error || !data.session) throw new PublicServiceError(error?.status ?? 401);
      },
      async signOut() {
        const { error } = await client.auth.signOut({ scope: 'local' });
        if (error) throw new PublicServiceError(error.status ?? 503);
        returnedFromSignInLink = false;
      },
      async submitTransfer(transfer, locale, id) {
        const result = await invoke<{ id: string }>('transfer-requests', { ...transfer, locale, id, action: 'submit' });
        if (result.id !== id) throw new PublicServiceError(503);
        return result.id;
      },
      async readTransfer(id) {
        const result = await invoke<TransferReceipt>('transfer-requests', { action: 'read', id });
        if (result.id !== id) throw new PublicServiceError(503);
        return result;
      }
    }
  };
}
