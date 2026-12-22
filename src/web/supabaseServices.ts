import { createClient, FunctionsHttpError } from '@supabase/supabase-js';
import type { AuthError, Session } from '@supabase/supabase-js';
import { publicSupabase } from '../config/publicSupabase';
import type { AccountSecurityServices, TransferReceipt } from '../core/services';
import type { SimulationServices, WebServices } from './simulationServices';
import type { WalletSnapshot } from '../core/wallet';
import type { CatalogueIssuer, MarketSnapshot } from '../core/market';
import { recoveryLinkAccessToken } from './authCallback';
import { parseRetryAfter } from './otpRetry';
import { AccountError, PublicServiceError } from './serviceErrors';
import { brvmCommand, brvmRole } from '../admin/brvmAccess';
import { clearMarketCache } from './simulationMarketCache';

// Persist a marker for the same Supabase session across reloads, without storing an extra token.
const recoveryKey = 'sirax.auth-recovery.' + publicSupabase.url;

function recoveryMarker(session: Session) {
  try {
    const payload = JSON.parse(atob(session.access_token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/')));
    if (typeof payload.session_id === 'string') return payload.session_id;
  } catch { /* Supabase validates the token separately. */ }
  return null;
}

function savedRecovery() {
  try { return sessionStorage.getItem(recoveryKey); } catch { return null; }
}

function saveRecovery(marker: string | null) {
  try {
    if (marker) sessionStorage.setItem(recoveryKey, marker);
    else sessionStorage.removeItem(recoveryKey);
  } catch { /* An active recovery still works without session storage. */ }
}

const privateAccountCodes = ['email_exists', 'user_already_exists', 'user_not_found'];

export function createSupabaseServices(preview: Pick<WebServices, 'getEstimate'> = {
  async getEstimate() { return { status: 'unavailable' }; }
}, prefetchWallet = false): WebServices {
  let recoveryToken = recoveryLinkAccessToken(window.location.hash);
  let recoverySession: Session | null = null;
  const retryByPath = new Map<string, number>();
  const accountListeners = new Set<() => void>();
  let owner: string | null | undefined;
  let authVersion = 0;
  let initialSession: Promise<Session | null> | undefined;
  let initialWallet: Promise<WalletSnapshot> | undefined;
  const client = createClient(publicSupabase.url, publicSupabase.key, {
    auth: { flowType: 'implicit' },
    global: { fetch: authFetch }
  });

  async function authFetch(input: RequestInfo | URL, init?: RequestInit) {
    const address = new URL(input instanceof Request ? input.url : String(input));
    const response = await fetch(input, init);
    if (address.origin === publicSupabase.url && (['/auth/v1/signup', '/auth/v1/resend', '/auth/v1/recover'].includes(address.pathname) ||
      (address.pathname === '/auth/v1/user' && init?.method === 'PUT') ||
      (address.pathname === '/auth/v1/token' && address.searchParams.get('grant_type') === 'password'))) {
      const retry = response.status === 429 ? parseRetryAfter(response.headers.get('Retry-After')) : undefined;
      if (retry === undefined) retryByPath.delete(address.pathname);
      else retryByPath.set(address.pathname, retry);
    }
    return response;
  }

  client.auth.onAuthStateChange((event, session) => {
    const nextOwner = session?.user.id ?? null;
    const changed = event === 'SIGNED_OUT' || (owner !== undefined && nextOwner !== owner);
    owner = nextOwner;
    if (changed) {
      clearMarketCache();
      authVersion++;
      initialSession = undefined;
      initialWallet = undefined;
      for (const listener of accountListeners) listener();
    }
    if (event === 'PASSWORD_RECOVERY' && session?.access_token === recoveryToken) recoverySession = session;
    if (event === 'SIGNED_OUT') clearRecovery();
  });

  function clearRecovery() {
    recoverySession = null;
    recoveryToken = null;
    saveRecovery(null);
  }

  async function session() {
    const { data, error } = await client.auth.getSession();
    if (error) throw new AccountError(error.status ?? 503, error.code);
    return data.session?.user && !data.session.user.is_anonymous ? data.session : null;
  }

  async function recoveryPending() {
    const current = await session();
    if (!current) return false;
    const marker = recoveryMarker(current);
    if (current.access_token !== recoveryToken && current.access_token !== recoverySession?.access_token &&
      (!marker || marker !== savedRecovery())) return false;
    const { data, error } = await client.auth.getUser(current.access_token);
    if (error && (error.status === 401 || error.status === 403)) {
      clearRecovery();
      return false;
    }
    if (error) throw new AccountError(error.status ?? 503, error.code);
    if (data.user?.id !== current.user.id) return false;
    saveRecovery(marker);
    return true;
  }

  async function authRequest<T>(path: string, request: () => Promise<{ data: T; error: null } | { data: unknown; error: AuthError }>,
    neutral = false): Promise<T | null> {
    retryByPath.delete(path);
    const { data, error } = await request();
    if (!error) return data;
    if (neutral && error.code && privateAccountCodes.includes(error.code)) return null;
    throw new AccountError(error.status ?? 503, error.code, retryByPath.get(path));
  }

  async function verifiedProfileUser() {
    const version = authVersion;
    const current = await session();
    if (!current) throw new AccountError(401, 'session_not_found');
    const data = await authRequest('/auth/v1/user', () => client.auth.getUser(current.access_token));
    if (version !== authVersion || data?.user?.id !== current.user.id) throw new AccountError(401, 'session_not_found');
    return data.user;
  }

  const factorName = 'SIRAX';
  const verifiedTotp = (user: Session['user']) => (user.factors ?? [])
    .filter(factor => factor.factor_type === 'totp' && factor.status === 'verified')
    .map(factor => ({ id: factor.id, name: factor.friendly_name }));

  async function listAccountFactors() {
    const version = authVersion;
    if (!await session()) throw new AccountError(401, 'session_not_found');
    const data = await authRequest('/auth/v1/factors', () => client.auth.mfa.listFactors());
    if (!data || version !== authVersion) throw new AccountError(401, 'session_not_found');
    return data;
  }

  function factorState(data: Awaited<ReturnType<typeof listAccountFactors>>) {
    return {
      totp: data.totp.map(factor => ({ id: factor.id, name: factor.friendly_name })),
      otherVerified: data.all.some(factor => factor.status === 'verified' && factor.factor_type !== 'totp')
    };
  }

  const security: AccountSecurityServices = {
    async factors() { return factorState(await listAccountFactors()); },
    async pending() {
      const version = authVersion;
      if (!await session()) return [];
      const factors = verifiedTotp(await verifiedProfileUser());
      if (!factors.length) return [];
      const assurance = await authRequest('/auth/v1/user', () => client.auth.mfa.getAuthenticatorAssuranceLevel());
      if (version !== authVersion) throw new AccountError(401, 'session_not_found');
      return assurance?.currentLevel === 'aal2' ? [] : factors;
    },
    async enroll() {
      const version = authVersion;
      const user = await verifiedProfileUser();
      if (verifiedTotp(user).length) throw new AccountError(409, 'mfa_already_enabled');
      for (const factor of user.factors ?? []) {
        if (factor.factor_type === 'totp' && factor.status === 'unverified' && factor.friendly_name === factorName) {
          await security.cancel(factor.id);
        }
      }
      if (version !== authVersion) throw new AccountError(401, 'session_not_found');
      const data = await authRequest('/auth/v1/factors', () => client.auth.mfa.enroll({
        factorType: 'totp', issuer: factorName, friendlyName: factorName
      }));
      if (!data || version !== authVersion) throw new AccountError(401, 'session_not_found');
      return { id: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
    },
    async verify(id, code) {
      if (!/^\d{6}$/.test(code)) throw new AccountError(400, 'invalid_mfa_code');
      const version = authVersion;
      await authRequest('/auth/v1/factors', () => client.auth.mfa.challengeAndVerify({ factorId: id, code }));
      const assurance = await authRequest('/auth/v1/user', () => client.auth.mfa.getAuthenticatorAssuranceLevel());
      if (version !== authVersion || assurance?.currentLevel !== 'aal2') throw new AccountError(403, 'mfa_verification_failed');
    },
    async cancel(id) {
      const version = authVersion;
      const user = await verifiedProfileUser();
      if (version === authVersion && user.factors?.some(factor => factor.id === id && factor.factor_type === 'totp' &&
        factor.status === 'unverified' && factor.friendly_name === factorName)) {
        await authRequest('/auth/v1/factors', () => client.auth.mfa.unenroll({ factorId: id }));
      }
    },
    async remove(id, code) {
      const version = authVersion;
      const initial = await session();
      if (!initial) throw new AccountError(401, 'session_not_found');

      async function requireSelectedFactor() {
        const factors = await listAccountFactors();
        if (version !== authVersion || !factors.totp.some(factor => factor.id === id)) {
          throw new AccountError(409, 'mfa_factor_unavailable');
        }
      }

      await requireSelectedFactor();
      if (code !== undefined) {
        await security.verify(id, code);
        await requireSelectedFactor();
      }
      const current = await session();
      if (version !== authVersion || current?.user.id !== initial.user.id) {
        throw new AccountError(401, 'session_not_found');
      }
      const level = await authRequest('/auth/v1/user',
        () => client.auth.mfa.getAuthenticatorAssuranceLevel(current.access_token));
      if (version !== authVersion) throw new AccountError(401, 'session_not_found');
      if (level?.currentLevel !== 'aal2') return { status: 'verification_required' };

      const removed = await authRequest('/auth/v1/factors', () => client.auth.mfa.unenroll({ factorId: id }));
      if (removed?.id !== id) throw new AccountError(503, 'mfa_removal_unconfirmed');

      // Refresh only this account's session, then confirm the selected factor is gone.
      if (version !== authVersion) throw new AccountError(401, 'session_not_found');
      const refreshed = await authRequest('/auth/v1/token', () => client.auth.refreshSession());
      if (version !== authVersion || refreshed?.session?.user.id !== initial.user.id) {
        throw new AccountError(401, 'session_not_found');
      }
      const remaining = await listAccountFactors();
      if (version !== authVersion || remaining.all.some(factor => factor.id === id)) {
        throw new AccountError(503, 'mfa_removal_unconfirmed');
      }
      return { status: 'removed', factors: factorState(remaining) };
    }
  };

  async function changeProfilePassword(currentPassword: string, password: string) {
    const version = authVersion;
    const user = await verifiedProfileUser();
    const email = user.email;
    if (!email) throw new AccountError(400, 'email_required');
    if (verifiedTotp(user).length) {
      const updated = await authRequest('/auth/v1/user', () => client.auth.updateUser({ current_password: currentPassword, password }));
      if (updated?.user?.id !== user.id || version !== authVersion) throw new AccountError(401, 'session_not_found');
      return;
    }
    const verifier = createClient(publicSupabase.url, publicSupabase.key, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false, storageKey: 'sirax-profile-' + crypto.randomUUID() },
      global: { fetch: authFetch }
    });
    let adopted = false;
    try {
      const result = await authRequest('/auth/v1/token', () => verifier.auth.signInWithPassword({ email, password: currentPassword }));
      const fresh = result?.session;
      const active = await session();
      if (!fresh || fresh.user.id !== user.id || active?.user.id !== user.id || version !== authVersion) {
        throw new AccountError(401, 'session_not_found');
      }
      // Keep the freshly verified session active when Auth revokes other sessions after the update.
      const restored = await authRequest('/auth/v1/user', () => client.auth.setSession(fresh));
      adopted = restored?.session?.user.id === user.id;
      if (!adopted || version !== authVersion) throw new AccountError(401, 'session_not_found');
      const updated = await authRequest('/auth/v1/user', () => verifier.auth.updateUser({ current_password: currentPassword, password }));
      if (updated?.user?.id !== user.id || version !== authVersion) throw new AccountError(401, 'session_not_found');
    } finally {
      if (!adopted) await verifier.auth.signOut({ scope: 'local' }).catch(() => {});
    }
  }

  async function invoke<T>(functionName: string, body: object): Promise<T> {
    const { data, error } = await client.functions.invoke<T>(functionName, { body });
    if (error instanceof FunctionsHttpError) throw new PublicServiceError(error.context.status);
    if (error || !data) throw new PublicServiceError(503);
    return data;
  }

  const simulation: SimulationServices | undefined = publicSupabase.simulation ? {
    async scope() { return (await session())?.user.id; },
    async request(path, init) {
      const address = new URL(path, 'http://simulation.local');
      const resource = new Map([
        ['/api/simulation', 'market'], ['/api/simulation/orders', 'orders'],
        ['/api/simulation/portfolio', 'portfolio'], ['/api/simulation/admin', 'admin'], ['/api/simulation/instruments', 'instruments'],
        ['/api/simulation/wallet', 'wallet'], ['/api/simulation/order-history', 'order-history'],
        ['/api/simulation/order-detail', 'order-detail'], ['/api/simulation/cash-statement', 'cash-statement']
      ]).get(address.pathname);
      if (!resource || address.origin !== 'http://simulation.local') return new Response(null, { status: 400 });
      const active = await session();
      if (!active) return new Response(null, { status: 401 });
      const historyRead = ['order-history','order-detail','cash-statement'].includes(resource);
      const payload = typeof init?.body === 'string' ? JSON.parse(init.body) : historyRead
        ? Object.fromEntries(['from','to','query','symbols','side','kind','status','direction','id']
          .filter(key=>address.searchParams.has(key)).map(key=>[key,address.searchParams.get(key)]))
        : resource === 'market' && address.searchParams.has('view') ? {view:address.searchParams.get('view')} : {};
      const write = init?.method === 'POST';
      const signal = write ? init?.signal : AbortSignal.any([AbortSignal.timeout(12_000), ...(init?.signal ? [init.signal] : [])]);
      return fetch(publicSupabase.url + '/functions/v1/brvm-simulation', {
        method: 'POST', cache: 'no-store', signal,
        headers: { Authorization: 'Bearer ' + active.access_token, apikey: publicSupabase.key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ resource, write, payload,
          symbol: address.searchParams.get('symbol'), before: address.searchParams.get('before'),
          period: address.searchParams.get('period') })
      });
    }
  } : undefined;

  async function simulatedWallet(path: string, body?: object) {
    if (!simulation) throw new PublicServiceError(503);
    const response = await simulation.request(path, body && { method: 'POST', body: JSON.stringify(body) });
    if (!response.ok) throw new PublicServiceError(response.status);
    return (await response.json() as { wallet: WalletSnapshot }).wallet;
  }

  async function readWallet(after?: string) {
    if (simulation) return simulatedWallet('/api/simulation/wallet' + (after ? '?before=' + encodeURIComponent(after) : ''));
    const result = await invoke<{ wallet: WalletSnapshot }>('virtual-wallet', { action: 'read', after });
    return result.wallet;
  }

  if (prefetchWallet) {
    const version = authVersion;
    initialSession = session();
    initialWallet = initialSession.then(async active => {
      if (!active || version !== authVersion) throw new AccountError(401, 'session_not_found');
      const snapshot = await readWallet();
      if (version !== authVersion) throw new AccountError(401, 'session_not_found');
      return snapshot;
    });
    // Hydration will handle the error when it consumes the initial request.
    void initialWallet.catch(() => {});
  }

  return {
    ...preview,
    simulation,
    market: {
      async catalogue() {
        const entries: CatalogueIssuer[] = [];
        const size = 50;
        for (;;) {
          const { data, error } = await client.rpc('sirax_brvm_catalogue_list', { p_offset: entries.length, p_limit: size });
          if (error?.code === 'PGRST202') return [];
          if (error) throw error;
          const page = data as CatalogueIssuer[];
          entries.push(...page);
          if (page.length < size) return entries;
        }
      },
      async company(symbol) {
        const { data, error } = await client.rpc('sirax_brvm_catalogue_company', { p_symbol: symbol, p_section: 'presentation' });
        if (error?.code === 'PGRST202') return null;
        if (error) throw error;
        return data as CatalogueIssuer | null;
      },
      async read() {
        const { data, error } = await client.rpc('sirax_brvm_pilot_close');
        if (error?.code === 'PGRST202') return null;
        if (error) throw error;
        return data as MarketSnapshot | null;
      }
    },
    inquiryAvailable: true,
    wallet: {
      onAccountChanged(callback) {
        accountListeners.add(callback);
        return () => { accountListeners.delete(callback); };
      },
      async read(after) {
        if (after === undefined && initialWallet) {
          const request = initialWallet;
          initialWallet = undefined;
          return request;
        }
        return readWallet(after);
      },
      async fund(action, id, amount) {
        if (simulation) return simulatedWallet('/api/simulation/wallet', { action, id, amount });
        const result = await invoke<{ wallet: WalletSnapshot }>('virtual-wallet', { action, id, amount });
        return result.wallet;
      }
    },
    async submitInquiry(inquiry, locale, id) {
      return (await import('./inquiryTransport')).submitPublicInquiry(inquiry, locale, id);
    },
    account: {
      security,
      async canOpenBrvmAdmin() {
        const version = authVersion;
        const role = brvmRole(await brvmCommand(publicSupabase.url, await session(), { action: 'access' }));
        return version === authVersion && role === 'super_admin';
      },
      profile: {
        async read() {
          const user = await verifiedProfileUser();
          const text = (value: unknown) => typeof value === 'string' ? value.trim() || null : null;
          return { email: text(user.email), fullName: text(user.user_metadata?.full_name), contact: text(user.phone) };
        },
        changePassword: changeProfilePassword,
        onAccountChanged(callback) {
          accountListeners.add(callback);
          return () => { accountListeners.delete(callback); };
        }
      },
      async signedIn() {
        const check = initialSession ?? session();
        initialSession = undefined;
        return !!await check && !(await security.pending()).length;
      },
      recoveryPending,
      async signInWithPassword(email, password) {
        const data = await authRequest('/auth/v1/token', () => client.auth.signInWithPassword({ email, password }));
        if (!data?.session) throw new AccountError(401, 'invalid_credentials');
        clearRecovery();
      },
      async registerWithPassword(email, password, redirectTo, fullName) {
        const data = await authRequest('/auth/v1/signup', () => client.auth.signUp({
          email, password, options: { emailRedirectTo: redirectTo, data: { full_name: fullName } }
        }), true);
        if (data?.session) clearRecovery();
        return !!data?.session;
      },
      async resendConfirmation(email, redirectTo) {
        await authRequest('/auth/v1/resend',
          () => client.auth.resend({ type: 'signup', email, options: { emailRedirectTo: redirectTo } }), true);
      },
      async sendPasswordReset(email, redirectTo) {
        await authRequest('/auth/v1/recover', () => client.auth.resetPasswordForEmail(email, { redirectTo }), true);
      },
      async resetPassword(password) {
        if (!await recoveryPending()) throw new AccountError(401, 'session_not_found');
        if ((await security.pending()).length) throw new AccountError(403, 'mfa_required');
        await authRequest('/auth/v1/user', () => client.auth.updateUser({ password }));
        clearRecovery();
      },
      async signOut() {
        clearMarketCache();
        const { error } = await client.auth.signOut({ scope: 'local' });
        if (error) throw new PublicServiceError(error.status ?? 503);
        clearRecovery();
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
