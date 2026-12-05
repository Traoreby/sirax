import { publicSupabase } from '../config/publicSupabase';
import { url } from '../content';
import type { Locale } from '../content';

const errorParameters = ['error', 'error_code', 'error_description'];

export function authRedirectTo(lang: Locale, register: boolean) {
  return new URL(url(lang, register ? 'register' : 'login'), publicSupabase.siteOrigin).href;
}

export function recoveryLinkAccessToken(hash: string) {
  const values = new URLSearchParams(hash.slice(1));
  if (values.get('type') !== 'recovery' || !values.get('refresh_token') ||
    errorParameters.some(name => values.has(name))) return null;
  return values.get('access_token') || null;
}

export function readAuthCallbackError(href: string) {
  const address = new URL(href);
  const fragment = new URLSearchParams(address.hash.slice(1));
  const parameters = [address.searchParams, fragment];
  const code = parameters.map(values => values.get('error_code')).find(Boolean);
  if (!code && !parameters.some(values => values.get('error') === 'access_denied')) return null;

  for (const values of parameters) {
    for (const name of errorParameters) values.delete(name);
  }
  if (address.hash.includes('=')) address.hash = fragment.toString();
  return {
    reason: code === 'otp_expired' ? 'expiredAuthLink' : 'invalidAuthLink',
    cleanPath: address.pathname + address.search + address.hash
  } as const;
}
