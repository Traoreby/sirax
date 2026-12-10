import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { SimulationTransport } from '../../simulationServices';
import type { LocaleProps } from '../types';

type Row = {symbol:string;name:string; status:string; enabled:boolean; startsOn:string|null; active:boolean};
const endpoint = '/api/simulation/instruments';

export function SimulationInstruments({ lang, transport, editable }: LocaleProps & {transport:SimulationTransport;editable:boolean}) {
  const t = (fr:string,en:string) => lang === 'fr' ? fr : en;
  const [rows,setRows] = useState<Row[]>();
  const [error,setError] = useState(false);
  const [notice,setNotice] = useState('');
  const [revision,setRevision] = useState(0);
  const [busy,setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void transport(endpoint,{signal:controller.signal}).then(async response => {
      if (!response.ok) throw new Error();
      const data = await response.json() as {rows:Row[]};
      if (!controller.signal.aborted) { setRows(data.rows); setError(false); }
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  },[transport,revision]);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const row = rows?.find(item => item.symbol === fields.get('symbol'));
    if (!row) return;
    setBusy(true);
    try {
      const response = await transport(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        action:row.enabled ? 'disable' : 'enable',symbol:row.symbol,reason:fields.get('reason')
      })});
      if (!response.ok) throw new Error();
      setNotice(row.enabled ? t('Instrument désactivé.','Instrument disabled.') : t('Activation prévue à la prochaine ouverture.','Activation scheduled for the next opening.'));
      setRevision(value => value + 1);
    } catch { setNotice(t('Commande refusée ou indisponible.','Command refused or unavailable.')); }
    finally { setBusy(false); }
  }

  return <section className="wallet-card">
    <h2>{t('Instruments simulés','Simulated instruments')}</h2>
    {error ? <><p role="alert">{t('Référentiel indisponible.','Register unavailable.')}</p>
      <button type="button" onClick={() => setRevision(value => value+1)}>{t('Réessayer','Retry')}</button></>
      : rows ? <>
        {rows.length ? <details><summary>{t('Voir les instruments et leurs statuts','View instruments and statuses')}</summary>
          <ul>{rows.map(row => <li key={row.symbol}>{row.symbol} · {row.name} · {row.active ? t('Actif','Active')
            : row.status!=='listed' ? t('Non éligible','Ineligible') : row.enabled
              ? t('Prévu le','Scheduled for') + ' ' + row.startsOn : t('Inactif','Inactive')}</li>)}</ul>
        </details> : <p>{t('Aucun catalogue officiel publié.','No published issuer catalogue.')}</p>}
        {editable && rows.some(row => row.symbol!=='SNTS' && row.status==='listed') && <form className="sim-order-form" onSubmit={submit}>
          <label>{t('Instrument','Instrument')}<select name="symbol" required>
            <option value="">{t('Sélectionner…','Select…')}</option>
            {rows.filter(row => row.symbol!=='SNTS' && row.status==='listed').map(row => <option key={row.symbol} value={row.symbol}>
              {row.symbol} · {row.enabled ? t('Désactiver','Disable') : t('Activer','Enable')}</option>)}
          </select></label>
          <label>{t('Motif','Reason')}<input name="reason" maxLength={240} required /></label>
          <button disabled={busy}>{t('Appliquer','Apply')}</button>
        </form>}
      </> : <p role="status">{t('Chargement…','Loading…')}</p>}
    <p role="status">{notice}</p>
  </section>;
}
