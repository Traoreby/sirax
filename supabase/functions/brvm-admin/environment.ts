const productionRef = 'ntonjvdvgrmqbzlcrlqy';
const productionOrigin = 'https://sirax-psi.vercel.app';
const projectReference = /^[a-z]{20}$/;
const poolerHost = /^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/;

export function brvmEnvironment(env: (key: string) => string | undefined) {
    const projectUrl = env('SUPABASE_URL')?.replace(/\/$/, '');
    const production = projectUrl === `https://${productionRef}.supabase.co`;
    const target = production ? env('SIRAX_BRVM_PRODUCTION_REF') : env('SIRAX_ADMIN_STAGING_REF');
    const connection = env('SIRAX_BRVM_DATABASE_URL');
    const fail = () => new Error('BRVM project or database configuration is invalid');

    if (!target || !projectReference.test(target) || (target === productionRef) !== production ||
        projectUrl !== `https://${target}.supabase.co` || !connection) throw fail();

    let databaseUrl: URL;
    try {
        databaseUrl = new URL(connection);
    } catch {
        throw fail();
    }
    if (databaseUrl.protocol !== 'postgresql:' || !poolerHost.test(databaseUrl.hostname)
        || databaseUrl.port !== '6543' || databaseUrl.pathname !== '/postgres'
        || databaseUrl.username !== `sirax_brvm_admin_edge.${target}` || !databaseUrl.password
        || databaseUrl.search || databaseUrl.hash) throw fail();

    const origins = production ? new Set([productionOrigin]) : new Set((env('SIRAX_ADMIN_ORIGINS') ?? '')
        .split(',').map(value => value.trim()).filter(Boolean));
    if (!production && !origins.size) throw fail();
    return { projectUrl, databaseUrl: databaseUrl.href, origins };
}
