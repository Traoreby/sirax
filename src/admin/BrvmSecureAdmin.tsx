import { BrvmCatalogue } from './BrvmCatalogue';
import { createClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { pages, sections } from '../design/brvmAdminNavigation';
import { publicSupabase } from '../config/publicSupabase';
import { AdminError, brvmCommand, brvmPath, brvmRole } from './brvmAccess';
import type { BrvmPayload, BrvmRole } from './brvmAccess';
import { BrvmPilot } from './BrvmPilot';

declare const __BRVM_RECIPE__: { project: string; publishableKey: string };
const integrated = typeof __BRVM_RECIPE__ === 'undefined';
const { project, publishableKey } = integrated
    ? { project: publicSupabase.url, publishableKey: publicSupabase.key }
    : __BRVM_RECIPE__;
const client = createClient(project, publishableKey, {
    auth: { persistSession: integrated, autoRefreshToken: true, detectSessionInUrl: false }
});
function catalogueCommand(action: string, reason: string, payload: Record<string, unknown> = {}) {
    return client.rpc('sirax_brvm_catalogue_command', { p_action: action, p_reason: reason, p_payload: payload });
}

function pilotCommand(action: string, reason: string, payload: Record<string, unknown> = {}) {
    return client.rpc('sirax_brvm_pilot_command', { p_action: action, p_reason: reason, p_payload: payload });
}
const fr = document.documentElement.lang === 'fr';
const t = (french: string, english: string) => fr ? french : english;
const alternate = integrated ? brvmPath(fr ? 'en' : 'fr') : fr ? '/en/' : '/fr/';
const roles = {
    super_admin: t('Super administrateur', 'Super administrator'),
    brvm_admin: t('Administrateur BRVM', 'BRVM administrator'),
    editor: t('Éditeur', 'Editor'),
    reviewer: t('Validateur', 'Reviewer')
};
const states = {
    active: t('Active', 'Active'),
    suspended: t('Suspendue', 'Suspended'),
    revoked: t('Révoquée', 'Revoked')
};
const actions = {
    grant: t('Attribuer', 'Grant'),
    suspend: t('Suspendre', 'Suspend'),
    revoke: t('Révoquer', 'Revoke'),
    initialize: t('Initialisation', 'Initialisation'),
    emergency_suspend: t('Suspension de secours', 'Emergency suspension'),
    recover: t('Récupération', 'Recovery')
};

type Role = BrvmRole;
type Membership = { user_id: string; role_code: Role; state: keyof typeof states; version: number };
type Audit = {
    id: string; occurred_at: string; action: keyof typeof actions; target_user_id: string;
    actor_user_id: string | null; operator_reference: string | null; reason: string;
    before_value: Membership | null; after_value: Membership;
};
type Action = 'grant' | 'suspend' | 'revoke';
type Access = { kind: 'login' | 'expired' | 'loading' | 'denied' | 'unavailable' } |
    { kind: 'ready'; role: Role } | { kind: 'mfa'; factors: { id: string; label: string }[]; secret?: string };
async function command<T>(payload: BrvmPayload): Promise<T> {
    const { data, error } = await client.auth.getSession();
    if (error) throw new AdminError(error.status === 400 || error.status === 401 ? 'session_expired' : 'service_unavailable');
    return brvmCommand<T>(project, data.session, payload);
}

function currentPage() {
    return pages.find(([id]) => location.hash === `#${id}`) ?? pages[0];
}

function Table({ columns, rows }: { columns: string[]; rows: { id: string; cells: ReactNode[] }[] }) {
    if (!rows.length) return <p>{t('Aucun résultat.', 'No results.')}</p>;
    return <div className="admin-table-scroll" role="region" aria-label={t('Résultats', 'Results')} tabIndex={0}>
        <table className="admin-table"><thead><tr>{columns.map(column => <th scope="col" key={column}>{column}</th>)}</tr></thead>
            <tbody>{rows.map(row => <tr key={row.id}>{row.cells.map((cell, i) => i === 0
                ? <th scope="row" key={columns[i]}>{cell}</th> : <td key={columns[i]}>{cell}</td>)}</tr>)}</tbody>
        </table>
    </div>;
}

function Permissions({ entries, onChange }: { entries: Membership[]; onChange: () => void }) {
    const [action, setAction] = useState<Action>('grant');
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy) return;
        const form = new FormData(event.currentTarget);
        setBusy(true);
        setMessage('');
        try {
            await command({
                action, target: form.get('target'), version: Number(form.get('version')), reason: form.get('reason'),
                ...(action === 'grant' ? { role: form.get('role') } : {})
            });
            onChange();
        } catch (error) {
            setMessage(error instanceof AdminError && error.message === 'version_or_state_conflict'
                ? t('La version ou l’état a changé. Actualisez la liste.', 'The version or state changed. Refresh the list.')
                : t('L’opération a été refusée ou n’a pas abouti.', 'The operation was denied or did not complete.'));
            if (error instanceof AdminError && ['auth_required', 'session_expired', 'mfa_required', 'access_denied'].includes(error.message)) onChange();
        } finally {
            setBusy(false);
        }
    }
    return <>
        <Table columns={[t('UUID Auth', 'Auth UUID'), t('Rôle', 'Role'), t('État', 'State'), 'Version']}
            rows={entries.map(row => ({ id: row.user_id, cells: [row.user_id, roles[row.role_code], states[row.state], row.version] }))} />
        <form className="admin-command-form" onSubmit={submit}>
            <h2>{t('Gérer une habilitation', 'Manage access')}</h2>
            <label>{t('Action', 'Action')}<select value={action} onChange={event => setAction(event.target.value as Action)}>
                {(['grant', 'suspend', 'revoke'] as const).map(key => <option key={key} value={key}>{actions[key]}</option>)}
            </select></label>
            <label>{t('UUID du compte Auth cible', 'Target Auth account UUID')}<input name="target" required maxLength={36} autoComplete="off" /></label>
            {action === 'grant' && <label>{t('Rôle', 'Role')}<select name="role">
                {Object.entries(roles).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>}
            <label>{t('Version attendue (0 si nouvelle)', 'Expected version (0 for new access)')}<input name="version" type="number" min="0" step="1" defaultValue="0" required /></label>
            <label>{t('Motif ou référence de ticket', 'Reason or ticket reference')}<input name="reason" maxLength={240} required /></label>
            <button className="admin-button" type="submit" disabled={busy}>{busy ? t('Traitement…', 'Working…') : actions[action]}</button>
            <p role="status">{message}</p>
        </form>
    </>;
}

function AdminData({ id, recheckAccess }: {
    id: 'roles' | 'audit'; recheckAccess: (code: string) => void;
}) {
    const [data, setData] = useState<
        { kind: 'loading' | 'error' } | { kind: 'roles'; entries: Membership[] } | { kind: 'audit'; entries: Audit[] }
    >({ kind: 'loading' });
    const [revision, refresh] = useState(0);
    function reload() {
        setData({ kind: 'loading' });
        refresh(value => value + 1);
    }
    useEffect(() => {
        let current = true;
        async function load() {
            try {
                if (id === 'roles') {
                    const entries = await command<Membership[]>({ action: 'memberships' });
                    if (current) setData({ kind: 'roles', entries });
                } else {
                    const entries = await command<Audit[]>({ action: 'audit' });
                    if (current) setData({ kind: 'audit', entries });
                }
            } catch (error) {
                if (!current) return;
                if (error instanceof AdminError && ['auth_required', 'session_expired', 'mfa_required', 'access_denied'].includes(error.message)) {
                    recheckAccess(error.message);
                }
                setData({ kind: 'error' });
            }
        }
        void load();
        return () => { current = false; };
    }, [id, revision, recheckAccess]);
    if (data.kind === 'loading') return <p role="status">{t('Chargement de la rubrique…', 'Loading section…')}</p>;
    if (data.kind === 'error') return <button type="button" className="admin-button" onClick={reload}>
        {t('Chargement indisponible · Réessayer', 'Could not load · Retry')}
    </button>;
    if (data.kind === 'roles') return <Permissions entries={data.entries} onChange={reload} />;
    if (data.kind === 'audit') return <Table
        columns={[t('Horodatage', 'Timestamp'), t('Action', 'Action'), t('Acteur', 'Actor'), t('Compte cible', 'Target account'), t('Versions', 'Versions'), t('Motif', 'Reason')]}
        rows={data.entries.map(event => ({ id: event.id, cells: [
            new Date(event.occurred_at).toLocaleString(fr ? 'fr-FR' : 'en-GB', { timeZone: 'UTC' }) + ' UTC',
            actions[event.action], event.actor_user_id ?? event.operator_reference, event.target_user_id,
            `${event.before_value?.version ?? '—'} → ${event.after_value.version}`, event.reason
        ] }))} />;
    return null;
}

function Admin() {
    const [page, setPage] = useState(currentPage);
    const [menu, setMenu] = useState(false);
    const [access, setAccess] = useState<Access>({ kind: 'loading' });
    const [revision, refresh] = useState(0);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const id = page[0];
    const recheckAccess = useCallback((code: string) => {
        if (code === 'access_denied') setAccess({ kind: 'denied' });
        else if (code === 'mfa_required') {
            setAccess({ kind: 'loading' });
            refresh(value => value + 1);
        } else setAccess({ kind: 'expired' });
    }, []);

    useEffect(() => {
        function navigate() {
            setPage(currentPage());
            setMenu(false);
        }
        window.addEventListener('hashchange', navigate);
        return () => window.removeEventListener('hashchange', navigate);
    }, []);

    useEffect(() => {
        let token: string | undefined;
        const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
            const nextToken = session?.access_token;
            if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' && token === nextToken) {
                token = nextToken;
                return;
            }
            token = nextToken;
            setAccess({ kind: 'loading' });
            refresh(value => value + 1);
        });
        return () => subscription.unsubscribe();
    }, []);

    useEffect(() => {
        let current = true;
        setAccess({ kind: 'loading' });
        async function load() {
            try {
                const role = brvmRole(await command({ action: 'access' }));
                if (current) setAccess({ kind: 'ready', role });
            } catch (error) {
                if (!current) return;
                const code = error instanceof AdminError ? error.message : '';
                if (code === 'mfa_required') {
                    const result = await client.auth.mfa.listFactors().catch(() => null);
                    if (!current) return;
                    if (result?.data) {
                        setAccess({ kind: 'mfa', factors: result.data.totp.map(factor =>
                            ({ id: factor.id, label: factor.friendly_name ?? t('Authentificateur', 'Authenticator') })) });
                    } else {
                        setAccess({ kind: 'unavailable' });
                    }
                } else {
                    const hadSession = code === 'auth_required' && !!(await client.auth.getSession()).data.session;
                    if (current) setAccess({ kind: code === 'session_expired' || hadSession ? 'expired'
                        : code === 'auth_required' ? 'login' : code === 'access_denied' ? 'denied' : 'unavailable' });
                }
            }
        }
        void load();
        return () => { current = false; };
    }, [revision]);

    async function authenticate(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy) return;
        const form = new FormData(event.currentTarget);
        setMessage('');
        setBusy(true);
        try {
            const result = access.kind === 'mfa'
                ? await client.auth.mfa.challengeAndVerify({ factorId: String(form.get('factor')), code: String(form.get('code')) })
                : await client.auth.signInWithPassword({ email: String(form.get('email')).trim(), password: String(form.get('password')) });
            if (result.error) throw result.error;
        } catch {
            setMessage(t('La vérification a échoué. Vérifiez vos identifiants ou réessayez.', 'Verification failed. Check your credentials or try again.'));
        } finally {
            setBusy(false);
        }
    }

    async function enroll() {
        if (busy || access.kind !== 'mfa') return;
        setMessage('');
        setBusy(true);
        try {
            const result = await client.auth.mfa.enroll({ factorType: 'totp' });
            if (!result.data || result.error) throw result.error;
            setAccess({ kind: 'mfa', secret: result.data.totp.secret,
                factors: [{ id: result.data.id, label: t('Nouvel authentificateur', 'New authenticator') }] });
        } catch {
            setMessage(t('Configuration du MFA indisponible.', 'MFA setup is unavailable.'));
        } finally {
            setBusy(false);
        }
    }

    async function signOut() {
        setBusy(true);
        try {
            const { error } = await client.auth.signOut({ scope: 'local' });
            if (error) throw error;
            setMessage('');
        } catch {
            setMessage(t('Déconnexion indisponible. Fermez cet onglet.', 'Sign-out unavailable. Close this tab.'));
        } finally {
            setBusy(false);
        }
    }

    const pilot = id === 'quotes';
    const catalogue = id === 'companies';
    const title = access.kind === 'ready' && (access.role === 'super_admin' || id === 'dashboard' || pilot || catalogue)
        ? t(page[1], page[2]) : t('Administration BRVM', 'BRVM administration');
    const visibleSections = access.kind === 'ready' && access.role === 'super_admin' ? sections
        : sections.slice(0, 2).map(([key, titleFr, titleEn, links]) =>
            [key, titleFr, titleEn, links.filter(([target]) => target === 'dashboard' || target === 'quotes' || target === 'companies')] as const);
    return <div className="admin-shell">
        <aside className="admin-sidebar">
            <div className="admin-sidebar-top">
                <a className="admin-brand" href="#dashboard"><img src={integrated ? '/assets/logo-compact.png' : '/logo.png'} alt="" width="40" height="40" /><strong>SIRAX</strong></a>
                {access.kind === 'ready' && <button className="admin-menu" type="button" aria-expanded={menu}
                    aria-controls="admin-navigation" onClick={() => setMenu(!menu)}>Menu</button>}
            </div>
            {access.kind === 'ready' && <nav id="admin-navigation" aria-label={title} className={menu ? 'admin-nav admin-nav--open' : 'admin-nav'}>
                {visibleSections.map(([key, titleFr, titleEn, links]) => <div className="admin-nav-group" key={key}>
                    <p className="admin-nav-title" id={`admin-group-${key}`}>{t(titleFr, titleEn)}</p>
                    <ul className="admin-nav-items" role="list" aria-labelledby={`admin-group-${key}`}>
                        {links.map(([path, labelFr, labelEn]) => <li key={path}><a href={`#${path}`}
                            aria-current={path === id ? 'page' : undefined} onClick={() => setMenu(false)}>{t(labelFr, labelEn)}</a></li>)}
                    </ul>
                </div>)}
            </nav>}
        </aside>
        <main className="admin-main">
            <div className="admin-topbar"><span>{integrated ? t('Administration BRVM', 'BRVM administration') : t('Recette · Phase 3A', 'Staging · Phase 3A')}</span>
                {integrated && <a href={fr ? '/fr/portefeuille/' : '/en/portfolio/'}>{t('Mon portefeuille', 'My portfolio')}</a>}
                <a lang={fr ? 'en' : 'fr'} href={`${alternate}#${id}`}>{t('English', 'Français')}</a></div>
            <header className="admin-heading"><h1>{title}</h1></header>
            <section className="admin-card admin-panel">
                {access.kind === 'loading' && <p role="status">{t('Vérification de l’accès…', 'Checking access…')}</p>}
                {access.kind === 'expired' && <p role="alert">{t('Votre session a expiré. Reconnectez-vous.', 'Your session has expired. Sign in again.')}</p>}
                {(access.kind === 'login' || access.kind === 'expired') && <form className="admin-command-form" onSubmit={authenticate}>
                    <label>{t('Adresse e-mail', 'Email address')}<input name="email" type="email" autoComplete="username" required /></label>
                    <label>{t('Mot de passe', 'Password')}<input name="password" type="password" autoComplete="current-password" required /></label>
                    <button className="admin-button" disabled={busy}>{t('Se connecter', 'Sign in')}</button>
                </form>}
                {access.kind === 'mfa' && <div>
                    <h2>{t('Vérification multifacteur', 'Multi-factor verification')}</h2>
                    {access.factors.length ? <form className="admin-command-form" onSubmit={authenticate}>
                        {access.secret && <p>{t('Ajoutez cette clé à votre application d’authentification, puis saisissez son code.', 'Add this setup key to your authenticator, then enter its code.')} <code>{access.secret}</code></p>}
                        <label>{t('Authentificateur', 'Authenticator')}<select name="factor">
                            {access.factors.map(factor => <option value={factor.id} key={factor.id}>{factor.label}</option>)}</select></label>
                        <label>{t('Code de vérification', 'Verification code')}<input name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required /></label>
                        <button className="admin-button" disabled={busy}>{t('Vérifier le code', 'Verify code')}</button>
                    </form> : <button type="button" className="admin-button" disabled={busy} onClick={() => void enroll()}>{t('Configurer un authentificateur', 'Set up an authenticator')}</button>}
                </div>}
                {access.kind === 'denied' && <p role="alert">{t('Cette session ne dispose pas d’une habilitation BRVM active.', 'This session does not have active BRVM access.')}</p>}
                {access.kind === 'unavailable' && <button type="button" className="admin-button" onClick={() => refresh(value => value + 1)}>{t('Service indisponible · Réessayer', 'Service unavailable · Retry')}</button>}
                {access.kind === 'ready' && pilot && <BrvmPilot key={access.role} role={access.role} fr={fr} command={pilotCommand} />}
                {access.kind === 'ready' && catalogue && <BrvmCatalogue key={access.role} role={access.role} fr={fr} command={catalogueCommand} />}
                {access.kind === 'ready' && !pilot && !catalogue && id !== 'dashboard' && access.role !== 'super_admin' &&
                    <p>{t('Cette rubrique est réservée au super administrateur.', 'This section is restricted to the super administrator.')}</p>}
                {access.kind === 'ready' && (id === 'roles' || id === 'audit') && access.role === 'super_admin' &&
                    <AdminData key={id} id={id} recheckAccess={recheckAccess} />}
                {access.kind === 'ready' && !pilot && !catalogue && (id === 'dashboard' || access.role === 'super_admin' && id !== 'roles' && id !== 'audit') &&
                    <p>{id === 'dashboard' ? roles[access.role] : t('Fonctionnalité indisponible dans la Phase 3A.', 'This feature is unavailable in Phase 3A.')}</p>}
                <p role="status">{message}</p>
                {access.kind !== 'login' && access.kind !== 'loading' && <button type="button" className="admin-button admin-quiet"
                    disabled={busy} onClick={() => void signOut()}>{t('Se déconnecter', 'Sign out')}</button>}
            </section>
        </main>
    </div>;
}

createRoot(document.getElementById('root')!).render(<Admin />);
