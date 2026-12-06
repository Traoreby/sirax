import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import postgres from 'npm:postgres@3.4.8';
import { adminHandler } from './handler.ts';
import { brvmEnvironment } from './environment.ts';

const { projectUrl, databaseUrl, origins } = brvmEnvironment(name => Deno.env.get(name));
const platformKeys = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');
let publishableKey: unknown;
if (platformKeys) {
    try {
        publishableKey = JSON.parse(platformKeys)?.default;
    } catch {
        throw new Error('BRVM publishable key configuration is invalid');
    }
}
const publicKey = typeof publishableKey === 'string' && publishableKey.startsWith('sb_publishable_')
    ? publishableKey : Deno.env.get('SUPABASE_ANON_KEY');
if (!publicKey) throw new Error('BRVM publishable key is unavailable');

const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const auth = createClient(projectUrl, publicKey, options);
const database = postgres(databaseUrl, {
    ssl: { rejectUnauthorized: true }, prepare: false, max: 1,
    connect_timeout: 5, idle_timeout: 10, onnotice: () => {}
});

Deno.serve(adminHandler({
    issuer: `${projectUrl}/auth/v1`,
    origins,
    log(event) {
        console.warn(JSON.stringify({ event: 'brvm_admin_security', ...event }));
    },
    async verify(token) {
        const { data, error } = await auth.auth.getClaims(token);
        if (error?.status && error.status >= 500) throw error;
        return data?.claims ?? null;
    },
    async command(identity, command) {
        try {
            const [row] = await database<{ result: unknown }[]>`
                select sirax_brvm_admin.sirax_brvm_admin_command(
                    ${identity.userId}::uuid, ${identity.sessionId}::uuid, ${command.action}::text,
                    ${command.target ?? null}::uuid, ${command.role ?? null}::text,
                    ${command.version ?? null}::integer, ${command.reason ?? null}::text
                ) as result
            `;
            return { data: row.result };
        } catch (error) {
            const code = error instanceof postgres.PostgresError ? error.code : 'unavailable';
            return { data: null, code };
        }
    }
}));
