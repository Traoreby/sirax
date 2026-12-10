import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { BrvmRole } from './brvmAccess';

const labels = {
    register_right: ['Enregistrer une autorisation', 'Register a licence'],
    revoke_right: ['Révoquer une autorisation', 'Revoke a licence'],
    import: ['Importer une clôture', 'Import a close'],
    approve: ['Approuver la révision', 'Approve revision'],
    publish: ['Publier la révision', 'Publish revision'],
    withdraw: ['Retirer la publication', 'Withdraw publication']
} as const;
type Action = keyof typeof labels;
const permissions: Record<BrvmRole, readonly Action[]> = {
    super_admin: ['register_right', 'revoke_right', 'import', 'approve', 'publish', 'withdraw'],
    brvm_admin: ['import', 'publish', 'withdraw'],
    editor: ['import'],
    reviewer: ['approve']
};
const fields = {
    source_name: ['Nom de la source', 'Source name'],
    source_url: ['Page officielle de la source', 'Official source page'],
    evidence: ['Référence du contrat signé', 'Signed agreement reference'],
    coverage_from: ['Première séance couverte', 'First covered session'],
    coverage_to: ['Dernière séance couverte', 'Last covered session'],
    valid_from: ['Début de validité (UTC)', 'Valid from (UTC)'],
    expires_at: ['Expiration (UTC)', 'Expires at (UTC)'],
    session_date: ['Date de séance', 'Trading date'],
    origin_url: ['URL officielle du bulletin', 'Official bulletin URL'],
    observed_at: ['Horodatage publié (UTC, facultatif)', 'Published timestamp (UTC, optional)'],
    close_xof: ['Clôture SNTS (XOF)', 'SNTS close (XOF)'],
    composite_points: ['BRVM Composite (points)', 'BRVM Composite (points)'],
    close_change_percent: ['Variation SNTS (%, facultatif)', 'SNTS change (%, optional)'],
    index_change_percent: ['Variation de l’indice (%, facultatif)', 'Index change (%, optional)'],
    volume: ['Volume SNTS (facultatif)', 'SNTS volume (optional)']
} as const;

type Queue = {
    rights: { id: string; source_name: string; expires_at: string; revoked_at: string | null;
        coverage_from: string; coverage_to: string }[];
    audit: { id: string; event: Action; subject: string; reason: string; occurred_at: string; actor: string }[] | null;
    revisions: {
        id: string; session_date: string; close_xof: number; composite_points: number; origin_url: string;
        approved: boolean; published: boolean | null; current_publication_id: string | null; conflict: boolean;
        published_close_xof: number | null; published_composite_points: number | null;
    }[];
};
type Result = { data: unknown; error: { code: string } | null };
type Command = (action: string, reason: string, payload?: Record<string, unknown>) => PromiseLike<Result>;

export function BrvmPilot({ role, fr, command }: { role: BrvmRole; fr: boolean; command: Command }) {
    const lang = fr ? 0 : 1;
    const t = (french: string, english: string) => fr ? french : english;
    const [queue, setQueue] = useState<Queue>();
    const [action, setAction] = useState<Action>(permissions[role][0]);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [version, reload] = useState(0);
    const pending = useRef(false);

    useEffect(() => {
        let active = true;
        void Promise.resolve(command('queue', '')).then(result => {
            if (!active) return;
            if (result.error) setError(result.error.code);
            else setQueue(result.data as Queue);
        }).catch(() => { if (active) setError('network'); });
        return () => { active = false; };
    }, [command, version]);

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (pending.current || !queue) return;
        const form = new FormData(event.currentTarget);
        const selected = queue.revisions.find(item => item.id === form.get('id'));
        const payload: Record<string, unknown> = Object.fromEntries(
            [...form].filter(([key, value]) => key !== 'reason' && value !== '')
        );
        for (const key of ['close_xof', 'composite_points', 'close_change_percent', 'index_change_percent', 'volume']) {
            if (payload[key] !== undefined) payload[key] = Number(payload[key]);
        }
        for (const key of ['valid_from', 'expires_at', 'observed_at']) {
            if (payload[key] !== undefined) payload[key] = String(payload[key]) + 'Z';
        }
        if (action === 'register_right') payload.manual_storage_and_authenticated_display_authorized = true;
        if (action === 'publish' || action === 'withdraw') payload.expected_publication_id = selected?.current_publication_id ?? null;
        pending.current = true;
        setBusy(true);
        setError('');
        setMessage('');
        try {
            const result = await command(action, String(form.get('reason')), payload);
            if (result.error) setError(result.error.code);
            else {
                const resultData = result.data as { id: string; unchanged: boolean };
                setMessage((resultData.unchanged ? t('Déjà enregistré', 'Already recorded') : t('Opération enregistrée', 'Operation saved')) + ' · ' + resultData.id);
            }
            reload(value => value + 1);
        } catch {
            setError('network');
        } finally {
            pending.current = false;
            setBusy(false);
        }
    }

    const textField = (name: keyof typeof fields, type: string, required = true, step?: string) =>
        <label key={name}>{fields[name][lang]}<input name={name} type={type} required={required} step={step} /></label>;
    const rightSelector = (name: string) => <label>{t('Autorisation', 'Licence')}<select name={name} required defaultValue="">
        <option value="" disabled>{t('Sélectionner', 'Select')}</option>
        {queue?.rights.filter(right => !right.revoked_at).map(right => <option key={right.id} value={right.id}>
            {right.source_name} · {right.coverage_from} → {right.coverage_to} · {right.id}
        </option>)}
    </select></label>;
    const targetRevisions = queue?.revisions.filter(revision =>
        action === 'approve' ? !revision.approved : action === 'withdraw' ? revision.published : revision.approved);

    return <div>
        <h2>{t('Pilote Sonatel et BRVM Composite', 'Sonatel and BRVM Composite pilot')}</h2>
        {error && <p role="alert">{error === 'PGRST202' ? t('Le pilote n’est pas installé dans cet environnement.', 'The pilot is unavailable in this environment.')
            : error === 'PT403' ? t('Accès refusé, autorisation expirée ou séparation des rôles requise.', 'Access denied, licence expired, or separate reviewers required.')
            : error === 'PT409' ? t('La publication a changé ou la révision doit être approuvée.', 'The publication has changed or the revision requires approval.')
            : error === 'PT400' ? t('Certaines données ne sont pas valides.', 'Some entries are invalid.')
            : t('L’opération a échoué. Réessayez.', 'The operation failed. Try again.')}</p>}
        {!queue && !error && <p role="status">{t('Chargement…', 'Loading…')}</p>}
        {queue && <>
            <form className="admin-command-form" onSubmit={submit}>
                <label>{t('Action', 'Action')}<select value={action} disabled={busy} onChange={event => setAction(event.target.value as Action)}>
                    {permissions[role].map(item => <option key={item} value={item}>{labels[item][lang]}</option>)}
                </select></label>
                {action === 'register_right' && <>
                    {textField('source_name', 'text')}{textField('source_url', 'url')}{textField('evidence', 'text')}
                    {textField('coverage_from', 'date')}{textField('coverage_to', 'date')}
                    {textField('valid_from', 'datetime-local')}{textField('expires_at', 'datetime-local')}
                    <label className="admin-pilot-confirm"><input type="checkbox" required /> {t('Le contrat couvre la collecte manuelle, le stockage et l’affichage aux utilisateurs connectés pour les deux séries du pilote.',
                        'The agreement covers manual collection, storage and signed-in display for both pilot series.')}</label>
                </>}
                {action === 'revoke_right' && rightSelector('id')}
                {action === 'import' && <>
                    {rightSelector('right_id')}{textField('session_date', 'date')}{textField('origin_url', 'url')}
                    {textField('observed_at', 'datetime-local', false, '1')}
                    {textField('close_xof', 'number', true, '0.0001')}{textField('composite_points', 'number', true, '0.0001')}
                    {textField('close_change_percent', 'number', false, '0.0001')}{textField('index_change_percent', 'number', false, '0.0001')}
                    {textField('volume', 'number', false, '1')}
                </>}
                {targetRevisions && ['approve', 'publish', 'withdraw'].includes(action) &&
                    <label>{t('Révision', 'Revision')}<select name="id" key={action} required defaultValue="">
                        <option value="" disabled>{t('Sélectionner', 'Select')}</option>
                        {targetRevisions.map(revision => <option key={revision.id} value={revision.id}>
                            {revision.session_date} · {revision.close_xof} XOF · {revision.composite_points} pts · {revision.id}
                        </option>)}
                    </select></label>}
                <label>{t('Motif', 'Reason')}<input name="reason" maxLength={240} required /></label>
                <button className="admin-button" disabled={busy}>{busy ? t('Traitement…', 'Submitting…') : labels[action][lang]}</button>
            </form>
            <p role="status">{message}</p>
            <h3>{t('Révisions récentes', 'Recent revisions')}</h3>
            {queue.revisions.length ? <ul>{queue.revisions.map(revision => <li key={revision.id}>
                <a href={revision.origin_url}>{revision.session_date}</a> · {revision.close_xof} XOF · {revision.composite_points} pts
                {' · '}{revision.published ? t('Publiée', 'Published') : revision.approved ? t('Approuvée', 'Approved') : t('À vérifier', 'Needs review')}
                {revision.conflict && <strong> · {t('Plusieurs valeurs à vérifier pour cette séance', 'Conflicting values for this session')}</strong>}
                {revision.published_close_xof !== null && !revision.published &&
                    <p>{t('Version publiée', 'Published version')} · {revision.published_close_xof} XOF · {revision.published_composite_points} pts</p>}
            </li>)}</ul> : <p>{t('Aucune révision.', 'No revisions.')}</p>}
            {queue.audit && <details>
                <summary>{t('Journal des décisions du pilote', 'Pilot audit trail')}</summary>
                <ul>{queue.audit.map(entry => <li key={entry.id}>
                    <time dateTime={entry.occurred_at}>{new Date(entry.occurred_at).toLocaleString(fr ? 'fr-FR' : 'en-GB', {
                        timeZone: 'UTC'
                    })} UTC</time> · {labels[entry.event][lang]} · {entry.reason}
                    <p>{t('Acteur', 'Actor')} {entry.actor} · {t('Objet', 'Subject')} {entry.subject}</p>
                </li>)}</ul>
            </details>}
        </>}
    </div>;
}
