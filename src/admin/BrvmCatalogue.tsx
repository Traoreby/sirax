import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { BrvmRole } from './brvmAccess';

type Command = (action: string, reason: string, payload?: Record<string, unknown>) =>
  PromiseLike<{data: unknown; error: { code?: string } | null}>;
type Right = { id: string; source: string; reference: string; expires_at: string; revoked_at: string | null };
type Revision = { id: string; right_id: string; observed_on: string; count: number; approved_by: string | null;
  published_at: string | null; withdrawn_at: string | null };
type Overview = { rights: Right[]; revisions: Revision[]; audit: {id:number;action:string;recorded_at:string;reason:string}[] };
type Entry = {
  symbol:string; name:string; country:string; sector:string; segment:string; status:string;
  aliases:string[]; listing_date:string|null; status_since:string|null; session_status:string|null;
  detail_source:string|null; website:string|null; website_source:string|null; archive:string|null;
  overview_fr:string|null; overview_en:string|null;
};
type Action = 'register_right' | 'revoke_right' | 'draft' | 'approve' | 'publish' | 'withdraw';

export function BrvmCatalogue({ fr, role, command }: {fr:boolean;role:BrvmRole;command:Command}) {
  const t = (f:string,e:string) => fr ? f : e;
  const [overview,setOverview] = useState<Overview>();
  const [failed,setFailed] = useState(false);
  const [reload,setReload] = useState(0);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const [review,setReview] = useState<Entry[]>();
  const allowed: Action[] = [];
  if (role==='super_admin') allowed.push('register_right','revoke_right');
  if (role==='editor' || role==='super_admin') allowed.push('draft');
  if (role==='reviewer' || role==='super_admin') allowed.push('approve');
  if (role==='brvm_admin' || role==='super_admin') allowed.push('publish','withdraw');
  const [action,setAction] = useState<Action>(allowed[0]);
  const labels: Record<Action,string> = {
    register_right:t('Enregistrer une autorisation','Record permission'), revoke_right:t('Révoquer une autorisation','Revoke permission'),
    draft:t('Importer un lot en brouillon','Import a draft batch'), approve:t('Approuver le lot','Approve batch'),
    publish:t('Publier le lot','Publish batch'), withdraw:t('Retirer la publication','Withdraw publication')
  };
  useEffect(() => {
    let active = true;
    void Promise.resolve(command('read','')).then(({data,error}) => {
      if (!active) return;
      if (error || !data) { setFailed(true); return; }
      setOverview(data as Overview); setFailed(false);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  },[command,reload]);

  async function inspect(id:string) {
    setReview(undefined);
    try {
      const {data,error} = await command('review','',{id});
      if (error) throw error;
      setReview(data as Entry[]);
    } catch { setNotice(t('Révision indisponible.','Revision unavailable.')); }
  }

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const field = (name:string) => String(fields.get(name) ?? '').trim();
    setNotice(''); setBusy(true);
    try {
      let payload:Record<string,unknown> = {id:field('id')};
      if (action==='register_right') payload = {source:field('source'),reference:field('reference'),expiresAt:field('expiry')+'T23:59:59Z'};
      if (action==='draft') {
        const batch = JSON.parse(field('batch')) as {observedOn?:string; records?:unknown};
        if (!batch.observedOn || !Array.isArray(batch.records)) throw new SyntaxError();
        payload = {rightId:field('id'),observedOn:batch.observedOn,records:batch.records};
      }
      const {error} = await command(action,field('reason'),payload);
      if (error) {
        setNotice(error.code==='PT403' ? t('Habilitation ou séparation des responsabilités requise.','Permission or separation of duties required.')
          : error.code==='PT409' ? t('Révision ou autorisation devenue incompatible.','The revision or permission is no longer compatible.')
          : t('Commande refusée. Vérifiez les champs.','Command refused. Check the fields.'));
        return;
      }
      setNotice(t('Commande journalisée.','Action recorded.'));
      form.reset(); setReload(value => value + 1);
    } catch (error) {
      setNotice(error instanceof SyntaxError ? t('Le lot JSON est invalide.','The JSON batch is invalid.')
        : t('Service indisponible.','Service unavailable.'));
    } finally { setBusy(false); }
  }
  if (failed) return <><p role="alert">{t('Catalogue indisponible.','Catalogue unavailable.')}</p>
    <button className="admin-button" onClick={() => setReload(value => value + 1)}>{t('Réessayer','Retry')}</button></>;
  if (!overview) return <p role="status">{t('Chargement du référentiel…','Loading issuer register…')}</p>;
  const revisionChoices = overview.revisions.filter(entry => action==='withdraw' ? entry.published_at && !entry.withdrawn_at
    : !entry.published_at && !entry.withdrawn_at && (action==='publish' ? entry.approved_by : !entry.approved_by));
  return <div>
    <h2>{t('Révisions du catalogue','Catalogue revisions')}</h2>
    {overview.revisions.length ? <ul>{overview.revisions.map(entry => <li key={entry.id}>
      <button type="button" className="admin-button admin-quiet" onClick={() => void inspect(entry.id)}>
        {entry.observed_on} · {entry.count} · {entry.withdrawn_at ? t('Retirée','Withdrawn') : entry.published_at ? t('Publiée','Published')
          : entry.approved_by ? t('Approuvée','Approved') : t('Brouillon','Draft')}</button>
    </li>)}</ul> : <p>{t('Aucune révision.','No revisions.')}</p>}
    {review && <div className="table-scroll"><table>
      <thead><tr>{[t('Symbole','Ticker'),t('Nom','Name'),t('Pays','Country'),t('Secteur','Sector'),t('Compartiment','Segment'),t('Statut','Status'),t('Données à vérifier','Data to review')]
        .map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>{review.map(row => <tr key={row.symbol}><th scope="row">{row.symbol}</th><td>{row.name}</td>
        <td>{row.country}</td><td>{row.sector}</td><td>{row.segment}</td><td>{row.status}</td><td>
          {(row.aliases.length>0 || row.listing_date || row.status_since || row.session_status || row.detail_source || row.website || row.archive || row.overview_fr) &&
            <details><summary>{t('Voir les détails','View details')}</summary>
              {row.aliases.length>0 && <p>{t('Alias','Aliases')} · {row.aliases.join(', ')}</p>}
              {row.listing_date && <p>{t('Introduction','Listing')} · {row.listing_date}</p>}
              {row.status_since && <p>{t('Statut depuis','Status since')} · {row.status_since}</p>}
              {row.session_status && <p>{t('Non coté à la séance de référence','Not quoted on the reference session')}</p>}
              {row.overview_fr && <p lang="fr">{row.overview_fr}</p>}
              {row.overview_en && <p lang="en">{row.overview_en}</p>}
              {row.detail_source && <p><a href={row.detail_source}>{t('Source du détail','Supporting source')}</a></p>}
              {row.website && <p>{row.website}{row.website_source && <> · <a href={row.website_source}>{t('Source du site','Website source')}</a></>}</p>}
              {row.archive && <p><a href={row.archive}>{t('Archives officielles','Official archive')}</a></p>}
            </details>}
        </td></tr>)}</tbody>
    </table></div>}
    <form className="admin-command-form" method="post" onSubmit={submit}>
      <label>{t('Commande','Action')}<select value={action} onChange={event => setAction(event.target.value as Action)}>
        {allowed.map(value => <option value={value} key={value}>{labels[value]}</option>)}</select></label>
      {action==='register_right' ? <>
        <label>{t('URL source BRVM','BRVM source URL')}<input name="source" type="url" required /></label>
        <label>{t('Référence de l’autorisation','Permission reference')}<input name="reference" maxLength={240} required /></label>
        <label>{t('Fin de validité (UTC)','Valid until (UTC)')}<input name="expiry" type="date" required /></label>
      </> : <label>{action==='draft' || action==='revoke_right' ? t('Autorisation','Permission') : t('Révision','Revision')}
        <select name="id" key={action} required>
          <option value="">{t('Sélectionner…','Select…')}</option>
          {action==='draft' || action==='revoke_right'
            ? overview.rights.filter(item => !item.revoked_at && (action==='revoke_right' || Date.parse(item.expires_at)>Date.now()))
              .map(item => <option value={item.id} key={item.id}>{item.reference}</option>)
            : revisionChoices.map(item => <option value={item.id} key={item.id}>{item.observed_on} · {item.count} · {item.id.slice(0,8)}</option>)}
        </select></label>}
      {action==='draft' && <label>{t('Lot JSON versionné','Versioned JSON batch')}<textarea name="batch" rows={7} maxLength={200_000} required /></label>}
      <label>{t('Motif','Reason')}<input name="reason" required maxLength={240} /></label>
      <button className="admin-button" disabled={busy}>{t('Appliquer','Apply')}</button>
    </form>
    <p role="status">{notice}</p>
    <details><summary>{t('Journal du catalogue','Catalogue audit log')}</summary><ul>{overview.audit.map(item =>
      <li key={item.id}>{new Intl.DateTimeFormat(fr?'fr':'en',{dateStyle:'short',timeStyle:'short',timeZone:'UTC'})
        .format(new Date(item.recorded_at))} UTC · {labels[item.action as Action] ?? item.action} · {item.reason}</li>)}</ul></details>
  </div>;
}
