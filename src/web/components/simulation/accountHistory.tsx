import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { Locale } from '../../../content';
import type { SimulationTransport } from '../../simulationServices';
import { trainingDirectory } from './catalogue';

type Mode = 'orders' | 'cash';
type Order = {
  id:string; priority:string; symbol:string; side:'buy'|'sell'; kind:'market'|'limit';
  accepted_at:string; quantity:string; filled:string; limit_price:string|null;
  status:'pending'|'partial'|'filled'|'cancelled'|'rejected'; terminal_reason:string|null;
  fee:string; turnover:string; average_price:string|null;
};
type Movement = {
  id:string; seq:string; kind:'initial'|'deposit'|'buy'|'sell'; amount:string;
  balance_before:string; balance_after:string; occurred_at:string;
  order_id:string|null; symbol:string|null; quantity:string|null; price:string|null; fee:string|null; executed_at:string|null;
};
type Detail = {
  executions:{id:string;at:string;quantity:string;price:string;fee:string;cash_delta:string}[];
  events:{at:string;status:Order['status'];reason:string|null}[];
};
type Page = { rows:(Order|Movement)[]; next:string|null };
type Filters = { from:string; to:string; query:string; side:string; kind:string; status:string; direction:string };

const statuses = {
  pending:['En attente','Pending'],partial:['Partiellement exécuté','Partially filled'],
  filled:['Exécuté','Filled'],cancelled:['Annulé','Cancelled'],rejected:['Rejeté','Rejected']
} as const;
const reasons: Record<string, readonly [string,string]> = {
  session_closed:['Séance clôturée','Session closed'],session_ended:['Fin de séance','End of session'],
  instrument_disabled:['Instrument désactivé','Instrument disabled'],engine_paused:['Simulation suspendue','Simulation paused'],
  user_cancelled:['Annulé par le client','Cancelled by user'],insufficient_cash:['Espèces insuffisantes','Insufficient cash'],
  insufficient_units:['Titres disponibles insuffisants','Insufficient shares'],quote_unavailable:['Cotation indisponible','Quote unavailable'],
  stale_quote:['Cotation périmée','Stale quote'],no_liquidity:['Liquidité indisponible','No liquidity'],
  liquidity_remainder:['Reliquat annulé faute de liquidité','Unfilled remainder cancelled']
};
const kinds = {initial:['Capital initial','Initial capital'],deposit:['Apport virtuel','Virtual deposit'],
  buy:['Achat','Buy'],sell:['Vente','Sell']} as const;

function initialFilters():Filters {
  const today = new Date();
  const previous = new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth()-3,1));
  const lastDay = new Date(Date.UTC(previous.getUTCFullYear(),previous.getUTCMonth()+1,0)).getUTCDate();
  previous.setUTCDate(Math.min(today.getUTCDate(),lastDay));
  return {from:previous.toISOString().slice(0,10),to:today.toISOString().slice(0,10),
    query:'',side:'',kind:'',status:'',direction:''};
}

function normalize(value:string) {
  return value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
}

function pagePath(mode:Mode, filters:Filters, cursor?:string) {
  const params = new URLSearchParams();
  for (const [key,value] of Object.entries(filters)) if (value) params.set(key,value);
  if (filters.query.trim()) {
    const query = normalize(filters.query.trim());
    const matching = trainingDirectory.filter(issuer => [issuer.name,issuer.symbol,...issuer.aliases]
      .some(value=>normalize(value).includes(query))).map(issuer=>issuer.symbol);
    if (matching.length) params.set('symbols',matching.join(','));
  }
  if (cursor) params.set('before',cursor);
  return '/api/simulation/' + (mode==='orders'?'order-history':'cash-statement') + '?' + params;
}

function formatter(lang:Locale) {
  const number = new Intl.NumberFormat(lang);
  const signed = new Intl.NumberFormat(lang,{signDisplay:'exceptZero'});
  const decimal = new Intl.NumberFormat(lang,{maximumFractionDigits:2});
  const time = new Intl.DateTimeFormat(lang,{hour:'2-digit',minute:'2-digit',timeZone:'UTC'});
  const day = new Intl.DateTimeFormat(lang,{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
  return {
    amount:(value:string)=>number.format(BigInt(value))+' XOF',
    signed:(value:string)=>signed.format(BigInt(value))+' XOF',
    price:(value:string|null)=>value===null?'—':decimal.format(Number(value))+' XOF',
    quantity:(value:string)=>number.format(BigInt(value)),
    time:(value:string)=>time.format(new Date(value))+' UTC',
    day:(value:string)=>day.format(new Date(value))
  };
}

function OrderCard({lang,order,transport,onChanged}:{lang:Locale;order:Order;transport:SimulationTransport;onChanged:(message:string)=>void}) {
  const fr=lang==='fr',column=fr?0:1;
  const t=(a:string,b:string)=>fr?a:b;
  const f=formatter(lang);
  const [expanded,setExpanded]=useState(false);
  const [detail,setDetail]=useState<Detail>();
  const [error,setError]=useState(false);
  const [retry,setRetry]=useState(0);
  const [confirm,setConfirm]=useState(false);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const lock=useRef(false);
  const canCancel=!order.terminal_reason && (order.status==='pending'||order.status==='partial');
  useEffect(()=>{
    if (!expanded || detail) return;
    const controller=new AbortController();
    setError(false);
    void transport('/api/simulation/order-detail?id='+encodeURIComponent(order.id),{signal:controller.signal,cache:'no-store'})
      .then(response=>{if(!response.ok) throw Error();return response.json() as Promise<Detail>})
      .then(value=>{if(!controller.signal.aborted)setDetail(value)})
      .catch(()=>{if(!controller.signal.aborted)setError(true)});
    return ()=>controller.abort();
  },[expanded,detail,order.id,retry,transport]);
  async function cancel(){
    if(lock.current||!canCancel)return;
    lock.current=true;setBusy(true);setNotice('');
    try {
      const response=await transport('/api/simulation/orders',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'cancel',id:order.id})});
      if(!response.ok)throw Error();
      const result=await response.json() as Order;
      onChanged(t('Ordre actualisé','Order updated')+' · '+statuses[result.status][column]);
    } catch {
      setNotice(t('Annulation non confirmée. Actualisez ou réessayez la même demande.',
        'Cancellation not confirmed. Refresh or retry the same request.'));
    } finally {lock.current=false;setBusy(false)}
  }
  const company=trainingDirectory.find(issuer=>issuer.symbol===order.symbol)?.name;
  return <details className="account-history-order" data-side={order.side} onToggle={event=>setExpanded(event.currentTarget.open)}>
    <summary>
      <div className="history-order-head"><div>
        <strong>{kinds[order.side][column]} {f.quantity(order.quantity)} {order.symbol}</strong>
        {company&&<small>{company}</small>}
      </div><time dateTime={order.accepted_at}>{f.time(order.accepted_at)}</time></div>
      <dl className="history-order-fields">
        <div><dt>{order.average_price!==null?t('Cours moyen exécuté','Average fill price'):order.kind==='limit'?t('Prix limite','Limit price'):t('Cours exécuté','Fill price')}</dt>
          <dd>{f.price(order.average_price??order.limit_price)}</dd></div>
        <div><dt>{t('Type','Type')}</dt><dd>{order.kind==='market'?t('Au marché','Market'):t('À cours limité','Limit')}</dd></div>
        <div><dt>{t('Référence','Reference')}</dt><dd title={order.id}>{order.id.slice(0,8).toUpperCase()}</dd></div>
        <div><dt>{t('Statut','Status')}</dt><dd className="history-status" data-status={order.status}>{statuses[order.status][column]}</dd></div>
      </dl>
      <span className="history-expand-label">{t('Détails de l’ordre','Order details')}<span aria-hidden="true">⌄</span></span>
    </summary>
    <div className="history-order-detail">
      <dl className="history-order-fields">
        <div><dt>{t('Quantité exécutée','Filled quantity')}</dt><dd>{f.quantity(order.filled)} / {f.quantity(order.quantity)}</dd></div>
        <div><dt>{t('Montant exécuté','Executed amount')}</dt><dd>{BigInt(order.filled)>0n?f.amount(order.turnover):'—'}</dd></div>
        <div><dt>{t('Commissions','Fees')}</dt><dd>{f.amount(order.fee)}</dd></div>
        <div><dt>{t('Validité','Validity')}</dt><dd>{t('Séance','Trading session')}</dd></div>
      </dl>
      <p className="history-reference">{t('Référence complète','Full reference')} · <code>{order.id}</code></p>
      {order.terminal_reason && reasons[order.terminal_reason] && <p>{reasons[order.terminal_reason][column]}</p>}
      {error ? <p role="alert">{t('Détails indisponibles.','Details unavailable.')} <button type="button" className="button outline" onClick={()=>setRetry(v=>v+1)}>{t('Réessayer','Retry')}</button></p>
        : !detail ? <p role="status">{t('Chargement des détails…','Loading details…')}</p>
          : <>
            <h3>{t('Exécutions','Fills')}</h3>
            {detail.executions.length?<ul className="history-fills">{detail.executions.map(fill=><li key={fill.id}>
              <span>{f.day(fill.at)} · {f.time(fill.at)}<br/>{f.quantity(fill.quantity)} × {f.price(fill.price)}</span>
              <span>{t('Commission','Fee')} {f.amount(fill.fee)}<br/><strong>{f.signed(fill.cash_delta)}</strong></span>
            </li>)}</ul>:<p>{t('Aucune exécution.','No fills.')}</p>}
            <h3>{t('Suivi de l’ordre','Order events')}</h3>
            <ul className="history-events">{detail.events.map((event,index)=><li key={index}>
              {f.day(event.at)} · {f.time(event.at)} · {statuses[event.status]?.[column]??event.status}
              {event.reason&&reasons[event.reason]?' · '+reasons[event.reason][column]:''}
            </li>)}</ul>
          </>}
      {canCancel && (confirm ? <div className="history-cancel">
        <p>{t('Annuler la quantité restante ?','Cancel the remaining quantity?')}</p>
        <button type="button" className="button outline" disabled={busy} onClick={()=>setConfirm(false)}>{t('Retour','Back')}</button>
        <button type="button" className="button primary" disabled={busy} onClick={()=>void cancel()}>{busy?t('Annulation…','Cancelling…'):t('Confirmer l’annulation','Confirm cancellation')}</button>
      </div>:<button type="button" className="button outline" onClick={()=>setConfirm(true)}>{t('Annuler le reliquat','Cancel remainder')}</button>)}
      {notice&&<p role="alert">{notice}</p>}
    </div>
  </details>;
}

function CashCard({lang,movement}:{lang:Locale;movement:Movement}) {
  const fr=lang==='fr',column=fr?0:1,f=formatter(lang);
  const t=(a:string,b:string)=>fr?a:b;
  const debit=BigInt(movement.amount)<0n;
  return <details className="account-history-cash" data-direction={debit?'debit':'credit'}>
    <summary>
      <span className="cash-direction-icon" aria-hidden="true">{debit?'−':'+'}</span>
      <span className="cash-movement-name">
        <small>{f.time(movement.occurred_at)}</small>
        <strong>{kinds[movement.kind][column]} {movement.symbol && movement.quantity ? f.quantity(movement.quantity)+' '+movement.symbol : ''}
          {movement.price!==null && ' · '+f.price(movement.price)}</strong>
      </span>
      <span className="cash-movement-value"><strong>{f.signed(movement.amount)}</strong><small>{t('Solde après','Balance after')} · {f.amount(movement.balance_after)}</small></span>
    </summary>
    <div className="history-order-detail">
      <dl className="history-order-fields">
        <div><dt>{t('Solde avant','Balance before')}</dt><dd>{f.amount(movement.balance_before)}</dd></div>
        <div><dt>{t('Solde après','Balance after')}</dt><dd>{f.amount(movement.balance_after)}</dd></div>
        {movement.fee!==null&&<div><dt>{t('Commission incluse','Included fee')}</dt><dd>{f.amount(movement.fee)}</dd></div>}
        {movement.executed_at&&<div><dt>{t('Exécution simulée','Simulated execution')}</dt><dd>{f.day(movement.executed_at)} · {f.time(movement.executed_at)}</dd></div>}
      </dl>
      <p className="history-reference">{t('Référence du mouvement','Movement reference')} · <code>{movement.id}</code></p>
      {movement.order_id&&<p className="history-reference">{t('Référence de l’ordre','Order reference')} · <code>{movement.order_id}</code></p>}
    </div>
  </details>;
}

export function AccountHistory({lang,mode,transport}:{lang:Locale;mode:Mode;transport:SimulationTransport}) {
  const fr=lang==='fr',column=fr?0:1, f=formatter(lang);
  const t=(a:string,b:string)=>fr?a:b;
  const [draft,setDraft]=useState(initialFilters);
  const [filters,setFilters]=useState(initialFilters);
  const [rows,setRows]=useState<Page['rows']>([]);
  const [next,setNext]=useState<string|null>(null);
  const [loading,setLoading]=useState(true);
  const [failure,setFailure]=useState<'network'|'session'|'wallet'>();
  const [revision,setRevision]=useState(0);
  const [notice,setNotice]=useState('');
  const controller=useRef<AbortController|null>(null);
  const busy=useRef(false);
  useEffect(()=>{
    const request=new AbortController();
    controller.current=request;
    busy.current=true;setLoading(true);setFailure(undefined);setRows([]);setNext(null);
    void read(request,filters);
    return ()=>request.abort();
  },[filters,revision,mode,transport]);
  async function read(request:AbortController,active:Filters,cursor?:string){
    try {
      const response=await transport(pagePath(mode,active,cursor),{signal:request.signal,cache:'no-store'});
      if(request.signal.aborted)return;
      if(!response.ok) {
        setFailure(response.status===401||response.status===403?'session':response.status===404?'wallet':'network');
        if(response.status===401||response.status===403){setRows([]);setNext(null)}
        return;
      }
      const page=await response.json() as Page;
      if(request.signal.aborted)return;
      setRows(previous=>cursor?[...new Map([...previous,...page.rows].map(row=>[row.id,row])).values()]:page.rows);
      setNext(page.next);setFailure(undefined);
    } catch {
      if(!request.signal.aborted)setFailure('network');
    } finally {
      if(!request.signal.aborted){busy.current=false;setLoading(false)}
    }
  }
  function apply(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    setNotice('');
    setFilters({...draft,query:draft.query.trim()});
  }
  function update(key:keyof Filters,value:string){setDraft(previous=>({...previous,[key]:value}))}
  function more(){
    if(busy.current||!next||!controller.current)return;
    busy.current=true;setLoading(true);setFailure(undefined);
    void read(controller.current,filters,next);
  }
  const groups=new Map<string,Page['rows']>();
  for(const row of rows){
    const day=new Date('accepted_at' in row?row.accepted_at:row.occurred_at).toISOString().slice(0,10);
    const group=groups.get(day);
    if(group)group.push(row);else groups.set(day,[row]);
  }
  const all=t('Tous','All');
  const options=(values:Record<string,readonly [string,string]>)=>Object.entries(values).map(([key,labels])=><option key={key} value={key}>{labels[column]}</option>);
  return <div className="account-history">
    <p className="history-context">{t('Portefeuille virtuel · XOF','Virtual portfolio · XOF')}</p>
    <form className="wallet-card history-filters" onSubmit={apply} aria-label={t('Filtres','Filters')}>
      <label className="history-search">{t('Recherche','Search')}<input type="search" maxLength={80} value={draft.query}
        placeholder={t('Société, symbole ou référence','Company, ticker or reference')} onChange={event=>update('query',event.currentTarget.value)}/></label>
      <label>{t('Du','From')}<input type="date" value={draft.from} max={draft.to||undefined} onChange={event=>update('from',event.currentTarget.value)}/></label>
      <label>{t('Au','To')}<input type="date" value={draft.to} min={draft.from||undefined} onChange={event=>update('to',event.currentTarget.value)}/></label>
      {mode==='orders'?<>
        <label>{t('Sens','Side')}<select value={draft.side} onChange={event=>update('side',event.currentTarget.value)}><option value="">{all}</option>{options({buy:kinds.buy,sell:kinds.sell})}</select></label>
        <label>{t('Type','Type')}<select value={draft.kind} onChange={event=>update('kind',event.currentTarget.value)}><option value="">{all}</option>{options({market:['Au marché','Market'],limit:['À cours limité','Limit']})}</select></label>
        <label>{t('Statut','Status')}<select value={draft.status} onChange={event=>update('status',event.currentTarget.value)}><option value="">{all}</option>{options(statuses)}</select></label>
      </>:<>
        <label>{t('Sens','Direction')}<select value={draft.direction} onChange={event=>update('direction',event.currentTarget.value)}><option value="">{all}</option>{options({credit:['Crédit','Credit'],debit:['Débit','Debit']})}</select></label>
        <label>{t('Opération','Movement')}<select value={draft.kind} onChange={event=>update('kind',event.currentTarget.value)}><option value="">{all}</option>{options(kinds)}</select></label>
      </>}
      <div className="history-filter-actions"><button className="button primary" type="submit">{t('Appliquer','Apply')}</button>
        <button type="button" className="button outline" onClick={()=>{const empty={...initialFilters(),from:'',to:''};setDraft(empty);setFilters(empty);setNotice('')}}>{t('Tout afficher','Show all')}</button></div>
    </form>
    {notice&&<p className="wallet-card" role="status">{notice}</p>}
    {failure&&<div className="wallet-card" role="alert"><p>{failure==='session'?t('Session expirée. Reconnectez-vous.','Session expired. Sign in again.')
      :failure==='wallet'?t('Créez votre portefeuille virtuel pour consulter vos opérations.','Create your virtual portfolio to see your activity.')
        :t('Données temporairement indisponibles.','Data temporarily unavailable.')}</p>
      <button type="button" className="button outline" onClick={()=>setRevision(v=>v+1)}>{t('Réessayer','Retry')}</button></div>}
    {Array.from(groups.entries()).map(([day,group])=><section className="history-day" key={day}>
      <h2>{f.day(day+'T00:00:00Z')}</h2>
      {group.map(row=>'accepted_at' in row?<OrderCard key={row.id} lang={lang} order={row} transport={transport}
        onChanged={message=>{setNotice(message);setRevision(v=>v+1)}}/>:<CashCard key={row.id} lang={lang} movement={row}/>)}
    </section>)}
    {loading&&<p className="wallet-card" role="status">{t('Chargement des opérations…','Loading activity…')}</p>}
    {!loading&&!failure&&!rows.length&&<p className="wallet-card" role="status">{t('Aucune opération pour cette période.','No activity for this period.')}</p>}
    {next&&!loading&&!failure&&<button className="button outline history-more" type="button" onClick={more}>{t('Afficher plus','Show more')}</button>}
  </div>;
}
