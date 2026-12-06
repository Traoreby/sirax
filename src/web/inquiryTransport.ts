import { createClient, FunctionsHttpError } from '@supabase/supabase-js';
import type { InquiryResult, PublicInquiry, RequestLocale } from '../core/services';
import { publicSupabase } from '../config/publicSupabase';
import { PublicServiceError } from './serviceErrors';

const client = createClient(publicSupabase.url, publicSupabase.key, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
});

export async function submitPublicInquiry(inquiry: PublicInquiry, locale: RequestLocale = 'fr', id: string = crypto.randomUUID()): Promise<InquiryResult> {
  const { data, error } = await client.functions.invoke<{ id: string }>('submit-inquiry', { body: { ...inquiry, locale, id } });
  if (error instanceof FunctionsHttpError && error.context.status === 429) return { status: 'rate_limited' };
  if (error || data?.id !== id) throw new PublicServiceError(error instanceof FunctionsHttpError ? error.context.status : 503);
  return { status: 'sent', id };
}
