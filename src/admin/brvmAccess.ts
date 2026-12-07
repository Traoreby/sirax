import type { Session } from '@supabase/supabase-js';

export type BrvmRole = 'super_admin' | 'brvm_admin' | 'editor' | 'reviewer';
export type BrvmPayload = { action: string; [key: string]: unknown };
export class AdminError extends Error {}

export const brvmPath = (lang: 'fr' | 'en') => '/' + lang + '/administration-brvm/';

export function brvmRole(data: unknown): BrvmRole {
    const role = (data as { role?: unknown } | null)?.role;
    if (role === 'super_admin' || role === 'brvm_admin' || role === 'editor' || role === 'reviewer') return role;
    throw new AdminError('access_denied');
}

export async function brvmCommand<T>(project: string, session: Session | null, payload: BrvmPayload): Promise<T> {
    if (!session || session.user.is_anonymous) throw new AdminError('auth_required');
    const response = await fetch(`${project}/functions/v1/brvm-admin`, {
        method: 'POST',
        cache: 'no-store',
        headers: { authorization: `Bearer ${session.access_token}`, 'content-type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
        throw new AdminError(response.status === 401 ? 'auth_required' :
            response.status === 403 && body?.error === 'mfa_required' ? 'mfa_required' :
            response.status === 403 && body?.error === 'access_denied' ? 'access_denied' :
            response.status === 409 ? 'version_or_state_conflict' : 'service_unavailable');
    }
    return body?.data as T;
}
