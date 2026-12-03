import { createClient, FunctionsHttpError } from '@supabase/supabase-js';
import { publicSupabase } from '../config/publicSupabase';
import type { PublicServices, TransferReceipt } from '../core/services';
import { signInLinkAccessToken } from './authCallback';

export class PublicServiceError extends Error {
  constructor(public status: number) { super('SIRAX request failed'); }
}

export function createSupabaseServices(preview: PublicServices): PublicServices {
  let signInLinkToken = signInLinkAccessToken(window.location.hash);
  let returnedFromSignInLink = false;
  const client = createClient(publicSupabase.url, publicSupabase.key);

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
        const { error } = await client.auth.signInWithOtp({
          email, options: { shouldCreateUser: createAccount, emailRedirectTo: redirectTo }
        });
        if (error) throw new PublicServiceError(error.status ?? 503);
      },
      async verifyCode(email, token) {
        const { data, error } = await client.auth.verifyOtp({ email, token, type: 'email' });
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
