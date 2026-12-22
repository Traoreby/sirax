import { canPollSimulation, simulationPollMs } from '../../simulationServices';
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { SimulationTransport } from '../../simulationServices';
import { SimulationInstruments } from './instruments';
import { url } from '../../../content';
import { companyProfile } from '../../../config/marketCompanies';
import { historyComplete } from '../../../core/marketSimulation';
import { PortfolioOverview } from '../portfolioOverview';
import { trainingDirectory } from './catalogue';
import { OrderTicket } from './orderTicket';
import type { TicketSelection } from './orderTicket';
import { SimulationOrders } from './orders-ui';

type Locale='fr'|'en';
type Point={id:string;at:string;kind:string;total:string|null;complete_session:boolean};
type Movement={id:string;seq:string;kind:'initial'|'deposit'|'buy'|'sell';amount:string;balance_after:string;occurred_at:string};
type Report={ cash:string; initial:string; deposits:string; reserved:string; available:string; realized:string;
  securities:string|null; total:string|null; latent:string|null; returnPercent:string|null; returnAsOf:string|null; asOf:string;
  marks:{symbol:string;quantity:string;cost:string;pru:string;quoteAt:string|null;price:string|null;value:string|null;latent:string|null}[];
  points:Point[];journal:Movement[] };
type Engine={clock:string;minutes:number;orders:{open:number;filled:number;partial:number;rejected:number};
  canConfigure: boolean;
  settings:{paused:boolean;resume_pending:boolean;next_minutes:number|null;next_volatility:number|null;volatility:number};
  events?:{id:number;sim_at:string;action:string;reason:string}[]};
const endpoint='/api/simulation/portfolio';
const dashboard=(lang:Locale)=>lang==='fr'?'/fr/marche-simule/':'/en/simulated-market/';
const translator=(lang:Locale)=>(fr:string,en:string)=>lang==='fr'?fr:en;
const stamp=(lang:Locale,at:string)=>new Intl.DateTimeFormat(lang,{dateStyle:'short',timeStyle:'short',timeZone:'UTC'}).format(new Date(at))+' UTC';

export function ValueChart({ points,lang }: {points:Point[];lang:Locale}) {
  const t=translator(lang);
  const visible=points.filter(point=>point.total!==null && point.complete_session);
  const [selected,setSelected]=useState<number|null>(null);
  const [width,setWidth]=useState(560);
  const chart=useRef<HTMLDivElement>(null);
  const gradientId=useId();
  const hasHistory=visible.length>=2;
  useEffect(()=>{
    const node=chart.current;
    if(!node || typeof ResizeObserver==='undefined') return;
    const observer=new ResizeObserver(([entry])=>setWidth(Math.max(240,Math.floor(entry.contentRect.width))));
    observer.observe(node);
    return ()=>observer.disconnect();
  },[hasHistory]);
  if(visible.length<2) return <p>{t('Historique de valorisation insuffisant.', 'Not enough valuation history.')}</p>;
  const values=visible.map(point=>BigInt(point.total!));
  const min=values.reduce((a,b)=>a<b?a:b);
  const max=values.reduce((a,b)=>a>b?a:b);
  const date0=Date.parse(points[0].at);
  const span=Math.max(1,Date.parse(points.at(-1)!.at)-date0);
  const left=60,right=width-16,top=20,bottom=205;
  const coord=(p:Point)=>[left+(Date.parse(p.at)-date0)/span*(right-left),
    max===min?(top+bottom)/2:bottom-Number((BigInt(p.total!)-min)*10000n/(max-min))/10000*(bottom-top)];
  const number=new Intl.NumberFormat(lang);
  const axis=new Intl.NumberFormat(lang,{notation:'compact',maximumFractionDigits:2});
  const current=visible[Math.min(selected??visible.length-1,visible.length-1)];
  const [cx,cy]=coord(current);
  const ticks=max===min?[min]:[min,min+(max-min)/2n,max];
  const segments:Point[][]=[];
  let segment:Point[]=[];
  for(const point of points) {
    const previous=segment.at(-1);
    const day=point.at.slice(0,10);
    if(point.total===null || !point.complete_session || (previous && previous.at.slice(0,10)!==day &&
      !historyComplete([previous.at.slice(0,10),day],2))) {
      if(segment.length) segments.push(segment);
      segment=[];
    }
    if(point.total!==null && point.complete_session) segment.push(point);
  }
  if(segment.length) segments.push(segment);
  return <>
    <div ref={chart} className="portfolio-chart-panel">
      <div className="market-history-readout"><strong>{number.format(BigInt(current.total!))} XOF</strong> · {stamp(lang,current.at)}</div>
      <svg className="sim-portfolio-chart" viewBox={'0 0 '+width+' 240'} role="img"
        aria-label={t('Valorisations enregistrées du portefeuille simulé', 'Recorded simulated portfolio valuations')}>
        <defs><linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity=".25" /><stop offset="100%" stopColor="currentColor" stopOpacity=".02" />
        </linearGradient></defs>
        {ticks.map((value,index)=>{
          const y=max===min?(top+bottom)/2:bottom-Number((value-min)*10000n/(max-min))/10000*(bottom-top);
          return <g key={index}><line x1={left} x2={right} y1={y} y2={y} className="market-history-gridline" />
            <text x={left-8} y={y+4} textAnchor="end">{axis.format(value)}</text></g>;
        })}
        {segments.map(rows=>rows.length===1
          ? <circle key={rows[0].id} cx={coord(rows[0])[0]} cy={coord(rows[0])[1]} r="3" />
          : <g key={rows[0].id}><polygon fill={'url(#'+gradientId+')'}
              points={coord(rows[0])[0]+','+bottom+' '+rows.map(p=>coord(p).join(',')).join(' ')+' '+coord(rows[rows.length-1])[0]+','+bottom} />
              <polyline className="market-history-line" points={rows.map(p=>coord(p).join(',')).join(' ')} /></g>)}
        <line x1={cx} x2={cx} y1={top} y2={bottom} className="market-history-cursor" />
        <circle cx={cx} cy={cy} r="4.5" className="chart-selected-point" />
        <text x={left} y="232">{new Intl.DateTimeFormat(lang,{month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(points[0].at))}</text>
        <text x={right} y="232" textAnchor="end">{new Intl.DateTimeFormat(lang,{month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(points[points.length-1].at))}</text>
      </svg>
      <label className="market-history-session">{t('Choisir une valorisation','Select a valuation')}
        <input type="range" min={0} max={visible.length-1} value={Math.min(selected??visible.length-1,visible.length-1)}
          aria-valuetext={number.format(BigInt(current.total!))+' XOF · '+stamp(lang,current.at)}
          onChange={event=>setSelected(Number(event.currentTarget.value))}/></label>
    </div>
    <details><summary>{t('Détail des valorisations', 'Valuation details')}</summary>
      <ul>{points.map(point=><li key={point.id}>{stamp(lang,point.at)} · {
        point.total===null ? t('Indisponible','Unavailable') : new Intl.NumberFormat(lang).format(BigInt(point.total))+' XOF'
      }{!point.complete_session && (' · '+t('Séance incomplète','Incomplete session'))}</li>)}</ul>
    </details>
  </>;
}

export function SimulationHoldings({lang,data,onSell}:{lang:Locale;data:Report;onSell?:(symbol:string)=>void}) {
  const t=translator(lang);
  const number=new Intl.NumberFormat(lang==='fr'?'fr-FR':'en-GB');
  const money=(value:string|null)=>value===null?t('Indisponible','Unavailable'):number.format(BigInt(value))+' XOF';
    const gain = data.latent === null ? null : BigInt(data.realized) + BigInt(data.latent);
    const signedMoney = (value: string | bigint | null) => value === null ? t('Indisponible','Unavailable') : (BigInt(value)>0n ? '+' : '') + money(String(value));
    const direction = (value: string | bigint | null): 'up' | 'down' | undefined => value === null || BigInt(value)===0n ? undefined : BigInt(value)>0n ? 'up' : 'down';
    return <PortfolioOverview lang={lang} simulated total={money(data.total)} gain={signedMoney(gain)} gainDirection={direction(gain)}
      performance={data.returnPercent===null ? t('Indisponible','Unavailable') : new Intl.NumberFormat(lang,{minimumFractionDigits:2,maximumFractionDigits:2,signDisplay:'exceptZero'}).format(Number(data.returnPercent))+' %'}
      performanceAsOf={data.returnPercent!==null && data.returnAsOf ? stamp(lang,data.returnAsOf) : undefined}
      cash={money(data.available)} reserved={money(data.reserved)} totalCash={money(data.cash)} securities={money(data.securities)}
      count={data.marks.length} partial={data.total===null} asOf={stamp(lang,data.asOf)} onSell={onSell} positions={data.marks.map(mark => ({
        symbol:mark.symbol, name:trainingDirectory.find(issuer=>issuer.symbol===mark.symbol)?.name ?? mark.symbol,
        quantity:number.format(BigInt(mark.quantity)), pru:new Intl.NumberFormat(lang,{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(mark.pru))+' XOF',
        price:money(mark.price), value:money(mark.value), gain:signedMoney(mark.latent), direction:direction(mark.latent), cost:money(mark.cost),
        date:mark.quoteAt ? stamp(lang,mark.quoteAt) : undefined, href:url(lang,'simulationCompany')+'?symbol='+encodeURIComponent(mark.symbol)
      }))} />;
}

export function SimulationPortfolio({lang,scope,transport=fetch,view='all',onRead}:{
  lang:Locale;scope:string;transport?:SimulationTransport;view?:'all'|'overview'|'positions'|'performance'|'cash'|'holdings';
  onRead?: (summary: { count: number; value: string | null } | undefined) => void;
}) {
  const t=translator(lang);
  const [period,setPeriod]=useState(0);
  const [data,setData]=useState<Report>();
  const [older,setOlder]=useState<Movement[]>([]);
  const [done,setDone]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const [readFailure,setReadFailure]=useState(false);
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [ticket,setTicket]=useState<TicketSelection>();
  const [openOrders,setOpenOrders]=useState(false);
  const pendingKey='sirax.simulation.deposit.'+scope;
  const [pending,setPending]=useState<{id:string;amount:string}|null>(()=>{
    try{return JSON.parse(sessionStorage.getItem(pendingKey)??'null');}catch{return null;}
  });
  const lock=useRef(false);
  const number=new Intl.NumberFormat(lang==='fr'?'fr-FR':'en-GB');
  const money=(value:string|null)=>value===null?t('Indisponible','Unavailable'):number.format(BigInt(value))+' XOF';
  const kindLabels={initial:t('Capital initial','Initial capital'),deposit:t('Apport','Deposit'),buy:t('Achat','Buy'),sell:t('Vente','Sell')};
  useEffect(()=>{
    const controller=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function load(){
      try{
        if (!canPollSimulation()) return;
        const response=await transport(endpoint+'?period='+period,{signal:controller.signal});
        if(!response.ok) throw new Error();
        const report:Report=await response.json();
        if(!controller.signal.aborted) {
          setData(report);
          setReadFailure(false);
          onRead?.({count:report.marks.length,value:report.securities});
        }
      }catch{
        if(!controller.signal.aborted) { setData(undefined); setReadFailure(true); onRead?.(undefined); }
      }finally{
        if(!controller.signal.aborted) timer=setTimeout(load,simulationPollMs);
      }
    }
    void load();
    return ()=>{controller.abort();clearTimeout(timer);};
  },[period,refresh,transport,onRead]);

  async function deposit(request:{id:string;amount:string}){
    if(lock.current)return;
    lock.current=true;
    setBusy(true);setPending(request);
    try{sessionStorage.setItem(pendingKey,JSON.stringify(request));}catch{/* Retry still available in memory. */}
    try{
      const response=await transport(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(request)});
      if(response.ok || response.status<500){
        setPending(null);
        try{sessionStorage.removeItem(pendingKey);}catch{/* Storage may be disabled. */}
      }
      if(!response.ok)throw new Error();
      setNotice(t('Apport enregistré.', 'Deposit recorded.'));
      setRefresh(value=>value+1);
    }catch{setNotice(t('Enregistrement non confirmé.', 'Deposit could not be confirmed.'));}
    finally{lock.current=false;setBusy(false);}
  }
  function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!pending)void deposit({id:crypto.randomUUID(),amount:String(new FormData(event.currentTarget).get('amount'))});
  }

  const journal=data?[...new Map([...data.journal,...older].map(row=>[row.id,row])).values()]:[];
  async function more(){
    if(lock.current || !journal.length)return;
    lock.current=true;setBusy(true);
    try{
      const response=await transport(endpoint+'?before='+encodeURIComponent(journal.at(-1)!.seq));
      if(!response.ok)throw new Error();
      const result:Report=await response.json();
      setOlder(rows=>[...rows,...result.journal]);setDone(result.journal.length<20);
    }catch{setNotice(t('Historique indisponible.', 'History unavailable.'));}
    finally{lock.current=false;setBusy(false);}
  }
  function sell(symbol:string) {
    const price = data?.marks.find(mark=>mark.symbol===symbol)?.price;
    setTicket({symbol,side:'sell',price:price == null ? undefined : Number(price)});
  }
  const orderDialog = ticket && <OrderTicket lang={lang} selection={ticket} scope={scope} transport={transport}
    onClose={()=>setTicket(undefined)} onConfirmed={()=>setRefresh(value=>value+1)} />;
  const pendingOrders = <details className="wallet-card portfolio-open-orders" open={openOrders}
    onToggle={event=>setOpenOrders(event.currentTarget.open)}>
    <summary>{t('Ordres en cours','Open orders')}</summary>
    {openOrders && <SimulationOrders lang={lang} scope={scope} symbol="" open={false} transport={transport}
      activeOnly onConfirmed={()=>setRefresh(value=>value+1)} />}
  </details>;
  if(view==='holdings' && data) return <><SimulationHoldings lang={lang} data={data} onSell={sell} />{pendingOrders}{orderDialog}</>;
  return <><section className="wallet-card sim-portfolio" id="portefeuille">
    {view !== 'performance' && <p className="sim-label">{t('MARCHÉ SIMULÉ — DONNÉES FICTIVES À DES FINS PÉDAGOGIQUES',
      'SIMULATED MARKET — FICTITIOUS DATA FOR EDUCATIONAL PURPOSES')}</p>}
    <h2>{t('Portefeuille virtuel', 'Virtual portfolio')}</h2>
    {!data ? readFailure ? <div role="alert">
      <p>{t('Le portefeuille virtuel n’a pas pu être chargé.', 'The virtual portfolio could not be loaded.')}</p>
      <button type="button" className="button outline" onClick={()=>{setReadFailure(false);setRefresh(value=>value+1);}}>{t('Réessayer','Try again')}</button>
    </div> : <p role="status">{t('Chargement du portefeuille virtuel…', 'Loading your virtual portfolio…')}</p> : <>
    {view !== 'cash' && <><dl className="sim-quote-grid">
      {[[t('Capital initial','Initial capital'),data.initial],[t('Apports cumulés','Cumulative deposits'),data.deposits],
        [t('Espèces totales','Total cash'),data.cash],[t('Espèces réservées','Reserved cash'),data.reserved],
        [t('Espèces disponibles','Available cash'),data.available],[t('Valeur des titres','Holdings value'),data.securities],
        [t('Valeur totale','Total value'),data.total],[t('Gains réalisés','Realized P&L'),data.realized],
        [t('Gains latents','Unrealized P&L'),data.latent]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{money(value)}</dd></div>)}
    </dl>
    <p>{t('Valorisation simulée au','Simulated valuation at')} {stamp(lang,data.asOf)}</p></>}
    {view==='all' && <><form className="sim-order-form" onSubmit={submit}>
      <label>{t('Apport virtuel (XOF)','Virtual deposit (XOF)')}<input name="amount" inputMode="numeric" pattern="[0-9]{1,18}" required /></label>
      <button disabled={busy||!!pending}>{t('Enregistrer l’apport','Add deposit')}</button>
    </form>
    {pending && <button type="button" disabled={busy} onClick={()=>void deposit(pending)}>{t('Réessayer le même apport','Retry the same deposit')}</button>}
    {notice && <p role="status">{notice}</p>}</>}
    {(view==='all' || view==='positions') && <><h3>{t('Valorisation des positions','Holdings valuation')}</h3>
    {data.marks.length ? <div className="table-scroll" role="region" aria-label={t('Positions virtuelles','Virtual holdings')} tabIndex={0}>
      <table className="sim-table">
        <thead><tr>{[t('Titre','Instrument'),t('Quantité','Quantity'),t('PRU','Average cost'),t('Coût restant','Remaining cost'),
          t('Dernier cours simulé','Last simulated quote'),t('Valeur','Value'),t('Gain latent','Unrealized P&L')]
          .map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{data.marks.map(mark=><tr key={mark.symbol}>
          <th scope="row"><a href={url(lang,'simulationCompany')+'?symbol='+encodeURIComponent(mark.symbol)}>
            {[companyProfile(mark.symbol)?.name, mark.symbol].filter(Boolean).join(' · ')}</a>
            <small><button type="button" className="button outline" aria-haspopup="dialog" onClick={()=>sell(mark.symbol)}>
              {t('Vendre virtuellement', 'Sell virtually')}</button></small></th>
          <td>{number.format(BigInt(mark.quantity))}</td>
          <td>{new Intl.NumberFormat(lang,{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(mark.pru))} XOF</td>
          <td>{money(mark.cost)}</td><td>{money(mark.price)}{mark.quoteAt && <small>{stamp(lang,mark.quoteAt)}</small>}</td>
          <td>{money(mark.value)}</td>
          <td className={mark.latent && BigInt(mark.latent)!==0n ? BigInt(mark.latent)>0n ? 'sim-up' : 'sim-down' : undefined}>{money(mark.latent)}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p>{t('Aucune position.','No holdings.')} <a href={url(lang,'simulation')}>{t('Voir le marché simulé','View simulated market')}</a></p>}</>}
    {(view==='all' || view==='performance') && <><h3>{t('Performance du portefeuille','Portfolio performance')}</h3>
    <div className="market-history-ranges" role="group" aria-label={t('Période','Period')}>
      {[0,5,30].map(value=><button key={value} type="button" aria-pressed={period===value} onClick={()=>{
        if(period!==value){setData(undefined);setPeriod(value);}
      }}>{value===0?t('Depuis le début du suivi','Since tracking began'):value+t(' séances',' sessions')}</button>)}
    </div>
    <p><strong>{data.returnPercent===null?t('Rendement indisponible','Return unavailable'):
      new Intl.NumberFormat(lang,{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(data.returnPercent))+' % · '+t('Rendement pondéré dans le temps','Time-weighted return')}</strong>
      {data.returnPercent!==null && data.returnAsOf && (' · '+stamp(lang,data.returnAsOf))}</p>
    <ValueChart points={data.points} lang={lang}/></>}
    {(view==='all' || view==='cash') && <><h3>{t('Journal des espèces','Cash ledger')}</h3>
    <ul>{journal.map(row=><li key={row.id}>{kindLabels[row.kind]} · {money(row.amount)} · {t('Solde','Balance')} {money(row.balance_after)}
      {' · '}{stamp(lang,row.occurred_at)}</li>)}</ul>
    {!done && data.journal.length===20 && <button type="button" disabled={busy} onClick={()=>void more()}>{t('Mouvements précédents','Earlier movements')}</button>}</>}
    </>}
  </section>{view==='positions' && data && pendingOrders}{orderDialog}</>;
}

export function SimulationAdmin({lang,transport=fetch,home}:{lang:Locale;transport?:SimulationTransport;home?:(lang:Locale)=>string}){
  const t=translator(lang);
  const [engine,setEngine]=useState<Engine>();
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [action,setAction]=useState('pause');
  const [refresh,setRefresh]=useState(0);
  const verbs={pause:t('Suspendre','Pause'),resume:t('Reprendre','Resume'),configure:t('Configurer','Configure'),clock_error:t('Anomalie de l’horloge','Clock fault')};
  useEffect(()=>{
    const ctl=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function load(){
      try{
        if (!canPollSimulation()) return;
        const response=await transport('/api/simulation/admin',{signal:ctl.signal});
        if(!response.ok)throw new Error();
        const value:Engine=await response.json();
        if(!ctl.signal.aborted)setEngine(value);
      }catch{if(!ctl.signal.aborted)setEngine(undefined);}
      finally{if(!ctl.signal.aborted)timer=setTimeout(load,simulationPollMs);}
    }
    void load();
    return()=>{ctl.abort();clearTimeout(timer);};
  },[refresh]);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    setBusy(true);
    const data=new FormData(event.currentTarget);
    try{
      const response=await transport('/api/simulation/admin',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action,reason:String(data.get('reason')),minutes:Number(data.get('minutes')),volatility:Number(data.get('volatility'))})});
      if(!response.ok)throw new Error();
      setNotice(t('Commande journalisée.','Command recorded.'));setRefresh(value=>value+1);
    }catch{setNotice(t('Commande refusée ou indisponible.','Command refused or unavailable.'));}
    finally{setBusy(false);}
  }
  return <div className={home ? 'sim-market' : 'wallet-workspace sim-market'}>
    {home ? <a href={home(lang)}>{t('Retour au marché simulé','Back to the simulated market')}</a> :
      <header className="sim-header"><a href={dashboard(lang)}>SIRAX</a><a href={dashboard(lang==='fr'?'en':'fr')+'admin/'}>{t('English','Français')}</a></header>}
    <p className="sim-label">{t('MARCHÉ SIMULÉ — DONNÉES FICTIVES À DES FINS PÉDAGOGIQUES','SIMULATED MARKET — FICTITIOUS DATA FOR EDUCATIONAL PURPOSES')}</p>
    {!home && <h1>{t('Administration du moteur','Engine administration')}</h1>}
    {!engine?<p role="status">{t('Administration indisponible. Vérifiez votre session opérateur.','Administration unavailable. Check your operator session.')}</p>:<>
      <section className="wallet-card">
        <p>{engine.settings.paused?t('Suspendu','Paused'):engine.settings.resume_pending?t('Reprise en attente','Resume pending'):t('Actif','Running')} · {stamp(lang,engine.clock)}</p>
        <p>{t('Volatilité active','Active volatility')} · {engine.settings.volatility} bps</p>
        <p>{t('Cadence active','Active interval')} · {engine.minutes} min</p>
        <p>{t('Ordres en attente','Open orders')} · {engine.orders.open} · {t('Exécutés','Filled')} {engine.orders.filled}
          {' · '}{t('Partiels','Partial')} {engine.orders.partial} · {t('Rejetés','Rejected')} {engine.orders.rejected}</p>
        {engine.settings.next_minutes && <p>{t('Cadence à la prochaine séance','Next session interval')} · {engine.settings.next_minutes} min</p>}
        {engine.canConfigure && <form className="sim-order-form" onSubmit={submit}>
          <label>{t('Commande','Command')}<select value={action} onChange={event=>setAction(event.currentTarget.value)}>
            {(['pause','resume','configure'] as const).map(value=><option key={value} value={value}>{verbs[value]}</option>)}
          </select></label>
          {action==='configure' && <>
            <label>{t('Cadence','Interval')}<select name="minutes">{[5,10,15].map(value=><option key={value}>{value}</option>)}</select></label>
            <label>{t('Volatilité (bps)','Volatility (bps)')}<input name="volatility" type="number" min="1" max="800" required /></label>
          </>}
          <label>{t('Motif','Reason')}<input name="reason" required maxLength={240}/></label>
          <button disabled={busy}>{t('Appliquer','Apply')}</button>
        </form>}
        {notice && <p role="status">{notice}</p>}
      </section>
      {home && <SimulationInstruments lang={lang} transport={transport} editable={engine.canConfigure} />}
      <section className="wallet-card"><h2>{t('Journal du moteur','Engine log')}</h2>
        {engine.events?.length ? <ul>{engine.events.map(event=><li key={event.id}>{stamp(lang,event.sim_at)} · {verbs[event.action as keyof typeof verbs]} · {event.reason}</li>)}</ul>
          : <p>{t('Aucun événement.','No events.')}</p>}
      </section>
    </>}
  </div>;
}

