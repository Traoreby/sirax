import { input, RequestError } from '../_shared/requests.ts';

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const roles = ['super_admin', 'brvm_admin', 'editor', 'reviewer'];
const reads = ['access', 'audit', 'memberships'];
const writes = ['grant', 'suspend', 'revoke'];

type Identity = { userId: string; sessionId: string };
type Command = { action: string; target?: string; version?: number; role?: string; reason?: string };
export type AdminSecurityEvent = {
    requestId: string;
    action: string;
    code: 'mfa_required' | 'access_denied' | 'version_or_state_conflict' | 'audit_write_failed' | 'service_unavailable';
};
export type AdminDependencies = {
    issuer: string;
    origins: Set<string>;
    verify(token: string): Promise<Record<string, unknown> | null>;
    command(identity: Identity, command: Command): Promise<{ data: unknown; code?: string }>;
    log?(event: AdminSecurityEvent): void;
};

function commandFrom(body: Record<string, unknown>): Command {
    const { action, target, version, role, reason } = body;
    if (typeof action !== 'string') throw new RequestError(400, 'invalid_request');
    if (reads.includes(action) && Object.keys(body).length === 1) return { action };
    if (!writes.includes(action) || typeof target !== 'string' || !uuid.test(target)
        || typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0 || version > 2147483647
        || typeof reason !== 'string' || !reason.trim() || reason.length > 240 || /[\x00-\x1f]/u.test(reason)
        || (action === 'grant' ? typeof role !== 'string' || !roles.includes(role) : role !== undefined)
        || Object.keys(body).some(key => !['action', 'target', 'version', 'role', 'reason'].includes(key))) {
        throw new RequestError(400, 'invalid_request');
    }
    return { action, target, version, role: typeof role === 'string' ? role : undefined, reason: reason.trim() };
}

export function adminHandler(deps: AdminDependencies) {
    return async (request: Request): Promise<Response> => {
        const origin = request.headers.get('origin');
        const headers = new Headers({
            'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', vary: 'Origin',
            'x-content-type-options': 'nosniff'
        });
        const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
        if (origin && !deps.origins.has(origin)) return reply(403, { error: 'forbidden_origin' });
        if (origin) {
            headers.set('access-control-allow-origin', origin);
            headers.set('access-control-allow-headers', 'authorization, content-type');
            headers.set('access-control-allow-methods', 'POST, OPTIONS');
            headers.set('access-control-expose-headers', 'x-request-id');
        }
        if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
        if (request.method !== 'POST') return reply(405, { error: 'method_not_allowed' });

        const requestId = crypto.randomUUID();
        headers.set('x-request-id', requestId);
        let action = 'unverified';
        function report(code: AdminSecurityEvent['code']) {
            deps.log?.({ requestId, action, code });
        }
        try {
            const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
            if (!token || token.length > 8192) throw new RequestError(401, 'auth_required');
            const claims = await deps.verify(token);
            if (!claims || claims.iss !== deps.issuer || claims.aud !== 'authenticated'
                || claims.role !== 'authenticated' || claims.is_anonymous === true
                || typeof claims.exp !== 'number' || claims.exp <= Date.now() / 1000
                || typeof claims.sub !== 'string' || !uuid.test(claims.sub)
                || typeof claims.session_id !== 'string' || !uuid.test(claims.session_id)) {
                throw new RequestError(401, 'auth_required');
            }
            action = 'authorization';
            if (claims.aal !== 'aal2') throw new RequestError(403, 'mfa_required');
            const command = commandFrom(await input(request));
            action = command.action;
            if (command.target?.toLowerCase() === claims.sub.toLowerCase()) throw new RequestError(403, 'access_denied');
            const { data, code } = await deps.command({ userId: claims.sub, sessionId: claims.session_id }, command);
            if (!code) return reply(200, { data });
            if (code === 'PT403') throw new RequestError(403, 'access_denied');
            if (code === 'PT409') throw new RequestError(409, 'version_or_state_conflict');
            if (code === 'PT404') throw new RequestError(404, 'unknown_membership');
            if (code === 'PT400') throw new RequestError(400, 'invalid_request');
            if (code === 'PT507') {
                report('audit_write_failed');
                return reply(503, { error: 'service_unavailable' });
            }
            throw new RequestError(503, 'service_unavailable');
        } catch (error) {
            if (error instanceof RequestError) {
                const code = error.code;
                if (code === 'mfa_required' || code === 'access_denied' || code === 'version_or_state_conflict'
                    || code === 'service_unavailable') report(code);
                return reply(error.status, { error: code });
            }
            report('service_unavailable');
            return reply(503, { error: 'service_unavailable' });
        }
    };
}
