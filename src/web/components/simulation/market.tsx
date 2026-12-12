import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Locale } from '../../../content';
import { url } from '../../../content';
import { companyProfile } from '../../../config/marketCompanies';
import type { CatalogueIssuer, MarketServices } from '../../../core/market';
import type { SimulationTransport } from '../../simulationServices';
import type { SimulationSnapshot } from '../../../../supabase/brvm-simulation/integration/store';
import { SimulationCatalogue } from './catalogue';
import { hostedSimulation } from '../../../config/publicSupabase';
import { canPollSimulation, simulationPollMs } from '../../simulationServices';
import { simulationCatalogueSearch, simulationHref } from './navigation';

const Charts = lazy(() => import('./charts'));
const SimulationMarketActivity = lazy(() => import('./charts').then(({SimulationMarketActivity}) => ({default:SimulationMarketActivity})));
const CatalogueOverview = lazy(() => import('../companyPage').then(({CatalogueOverview}) => ({default:CatalogueOverview})));
const SonatelOverview = lazy(() => import('../companyPage').then(({SonatelOverview}) => ({default:SonatelOverview})));
const CompanyFinancials = lazy(() => import('../companyFinancials').then(({CompanyFinancials}) => ({default:CompanyFinancials})));
const CompanyDocuments = lazy(() => import('../companyDocuments').then(({CompanyDocuments}) => ({default:CompanyDocuments})));
const SimulationOrders = lazy(() => import('./orders-ui').then(({SimulationOrders}) => ({default:SimulationOrders})));
const SimulationPortfolio = lazy(() => import('./portfolio-ui').then(({SimulationPortfolio}) => ({default:SimulationPortfolio})));

const labels = (lang: Locale) => (fr: string, en: string) => lang === 'fr' ? fr : en;
function VisibleChart({children}: {children: ReactNode}) {
  const container = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!container.current || typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    }, {rootMargin:'180px'});
    observer.observe(container.current);
    return () => observer.disconnect();
  }, []);
  return <div ref={container}>{visible && children}</div>;
}

export function SimulationMarket({ lang, symbol, rootPath, companyPath = rootPath, otherPath, orderScope, transport = fetch, market, ordersEnabled = true,
  portfolioEnabled = true, embedded = false, routeSearch = '', snapshots }: { lang: Locale; symbol: string; rootPath: string; companyPath?: string; otherPath: string;
  orderScope: string; transport?: SimulationTransport; market?: MarketServices; ordersEnabled?: boolean; portfolioEnabled?: boolean; embedded?: boolean;
  routeSearch?: string; snapshots?: Map<string, SimulationSnapshot> }) {
  const intl = lang === 'fr' ? 'fr-FR' : 'en-GB';
  const t = labels(lang);
  const query = symbol ? '?symbol=' + encodeURIComponent(symbol) : '';
  const format = new Intl.NumberFormat(intl, { maximumFractionDigits: 2 });
  const signed = new Intl.NumberFormat(intl, { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
  const dateTime = new Intl.DateTimeFormat(intl, { dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC' });
  const unavailable = t('Données indisponibles', 'Data unavailable');
  const [snapshot, setSnapshot] = useState(() => snapshots?.get(symbol));
  const [catalogueSnapshot, setCatalogueSnapshot] = useState(() => embedded && symbol ? snapshots?.get('') : undefined);
  const currentSnapshot = snapshot ?? catalogueSnapshot;
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [ticket, setTicket] = useState(() => embedded && !!symbol &&
    (new URLSearchParams(routeSearch).get('side') === 'sell' ||
      (typeof window !== 'undefined' && window.location.hash === '#simulation-orders')));
  const ticketHeading = useRef<HTMLHeadingElement>(null);
  const [publishedIssuers, setIssuers] = useState<readonly CatalogueIssuer[]>([]);
  const issuers = hostedSimulation ? snapshot?.catalogue ?? [] : publishedIssuers;
  const [catalogueFailed, setCatalogueFailed] = useState(false);
  const [section, setSection] = useState<'overview' | 'quotes' | 'financials' | 'documents'>('quotes');
  useEffect(() => {
    if (hostedSimulation) return;
    let active = true;
    market?.catalogue?.().then(rows => { if (active) { setIssuers(rows); setCatalogueFailed(false); } })
      .catch(() => { if (active) setCatalogueFailed(true); });
    return () => { active = false; };
  }, [market, orderScope]);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let loading = false;
    async function load() {
      if (loading) return;
      if (!canPollSimulation()) { timer = setTimeout(load, simulationPollMs); return; }
      loading = true;
      setRefreshing(true);
      try {
        const response = await transport('/api/simulation' + query, { signal: controller.signal, cache: 'no-store' });
        if (!controller.signal.aborted && (response.status === 401 || response.status === 403)) {
          snapshots?.clear();
          setSnapshot(undefined);
          setCatalogueSnapshot(undefined);
        }
        if (!response.ok) throw new Error('unavailable');
        const data = await response.json() as SimulationSnapshot;
        if (!controller.signal.aborted) {
          snapshots?.set(symbol, data);
          setSnapshot(data);
          setFailed(false);
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        loading = false;
        if (!controller.signal.aborted) { setRefreshing(false); timer = setTimeout(load, simulationPollMs); }
      }
    }
    function resume() {
      if (document.visibilityState !== 'visible' || loading) return;
      clearTimeout(timer);
      void load();
    }
    void load();
    document.addEventListener('visibilitychange', resume);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [transport, query, symbol, snapshots, attempt]);
  const quote = currentSnapshot?.equities.find(row => row.symbol === symbol);
  const issuer = (hostedSimulation ? currentSnapshot?.catalogue ?? [] : issuers).find(row => row.symbol === symbol);
  const company = companyProfile(symbol);
  const name = issuer?.name ?? quote?.name ?? company?.name ?? symbol;
  const ticketAvailable = quote?.tradable === true && (!issuer || issuer.status === 'listed');
  useEffect(() => { if (ticket && ticketAvailable) ticketHeading.current?.focus(); }, [ticket, ticketAvailable]);
  const fallback = <p role="status">{t('Chargement…', 'Loading…')}</p>;
  return <div className={embedded ? "sim-market" : "wallet-workspace sim-market"}>
    {!embedded && <header className="sim-header">
      <a href={rootPath}><img width="40" height="40" src="/logo.png" alt="" /> SIRAX</a>
      {portfolioEnabled && <a href="#portefeuille">{t('Portefeuille', 'Portfolio')}</a>}
      <a lang={lang === 'fr' ? 'en' : 'fr'} href={otherPath + query}>{t('English', 'Français')}</a>
    </header>}
    <p className="sim-label">{t('MARCHÉ SIMULÉ — DONNÉES FICTIVES À DES FINS PÉDAGOGIQUES',
      'SIMULATED MARKET — FICTITIOUS DATA FOR EDUCATIONAL PURPOSES')}</p>
    <div className="wallet-heading">
      <h1 id="simulation-heading" tabIndex={-1}>{symbol ? name : t('Marché simulé', 'Simulated market')}</h1>
      {symbol && <a href={simulationHref(rootPath, simulationCatalogueSearch(routeSearch))}>{t('Retour au marché simulé', 'Back to the simulated market')}</a>}
    </div>
    {failed && <div className="sim-retry"><p role="alert">{t('Actualisation indisponible.', 'Unable to refresh.')}</p>
      <button type="button" className="button outline" onClick={() => setAttempt(value => value + 1)}>{t('Réessayer', 'Try again')}</button></div>}
    {!currentSnapshot && !failed && <p role="status">{t('Chargement du marché simulé…', 'Loading simulated market…')}</p>}
    {currentSnapshot && <div className="wallet-ticker sim-ticker">
      <strong>{currentSnapshot.paused ? t('Simulation suspendue','Simulation paused') :
        currentSnapshot.open ? t('Séance ouverte', 'Session open') : t('Séance clôturée', 'Session closed')}</strong>
      <span>{t('Horloge simulée', 'Simulated clock')} · {dateTime.format(new Date(currentSnapshot.now))} UTC</span>
      <span>{t('Dernière cotation simulée', 'Last simulated quote')} · {dateTime.format(new Date(currentSnapshot.quotesAt))} UTC</span>
      {!symbol && <strong>{t('Composite simulé', 'Simulated Composite')} · {format.format(currentSnapshot.composite)} pts</strong>}
      {(failed || refreshing) && <span>{t('Dernier état reçu', 'Last received snapshot')}{refreshing && !failed ? t(' · Actualisation…', ' · Refreshing…') : ''}</span>}
    </div>}
    {currentSnapshot && quote && embedded && <section className="wallet-card sim-trade-summary" aria-label={t('Cotation simulée', 'Simulated quote')}>
      <div><small>{currentSnapshot.open ? t('Dernier cours simulé', 'Last simulated price') : t('Clôture simulée', 'Simulated close')}</small>
        <strong>{format.format(quote.close)} XOF</strong><span>{signed.format(quote.change)} XOF · {signed.format(quote.changePercent)} %</span>
        <time dateTime={currentSnapshot.quotesAt}>{dateTime.format(new Date(currentSnapshot.quotesAt))} UTC</time></div>
      {ticketAvailable && <button className="button primary" type="button" aria-expanded={ticket} aria-controls="simulation-ticket"
        onClick={() => { if (ticket) ticketHeading.current?.focus(); else setTicket(true); }}>
        {t('Acheter ou vendre', 'Buy or sell')}</button>}
    </section>}
    {!symbol && (snapshot || issuers.length>0 || catalogueFailed) &&
      <SimulationCatalogue lang={lang} issuers={issuers} equities={snapshot?.equities ?? []} companyPath={companyPath} routeSearch={routeSearch} failed={catalogueFailed} />}
    {snapshot && !symbol && <VisibleChart><Suspense fallback={fallback}>
      <SimulationMarketActivity lang={lang} snapshot={snapshot} companyPath={companyPath} />
    </Suspense></VisibleChart>}
    {embedded && symbol && (issuer || company || quote) && <>
      <nav className="market-history-ranges" aria-label={t('Rubriques de la société', 'Company sections')}>
        {([['overview',t('Présentation', 'Overview')],['quotes',t('Informations boursières simulées', 'Simulated market data')],
          ['financials',t('Informations financières', 'Financial information')],['documents',t('Documents officiels', 'Official documents')]] as const)
          .map(([key,label])=><button key={key} type="button" aria-pressed={section===key} onClick={()=>setSection(key)}>{label}</button>)}
      </nav>
      <Suspense fallback={fallback}>{section==='overview' && (company ? <SonatelOverview lang={lang} profile={company} />
        : issuer ? <CatalogueOverview lang={lang} issuer={issuer} /> : <p>{unavailable}</p>)}
      {section==='financials' && <CompanyFinancials lang={lang} symbol={symbol} />}
      {section==='documents' && <CompanyDocuments lang={lang} symbol={symbol} company={name}
        archive={company?.sources.reports} loadArchive={issuer ? market?.companyArchive : undefined} />}</Suspense>
    </>}
    {currentSnapshot && quote && (!embedded || section==='quotes') && <>
      <section className="wallet-card">
        <h2>{quote.symbol} · {quote.date}</h2>
        <p>{t('Variation de séance', 'Session change')} · {signed.format(quote.change)} XOF · {signed.format(quote.changePercent)} %</p>
        <dl className="sim-quote-grid">
          {[[t('Ouverture', 'Open'), quote.open, 'XOF'], [t('Plus haut', 'High'), quote.high, 'XOF'],
            [t('Plus bas', 'Low'), quote.low, 'XOF'], [currentSnapshot.open ? t('Dernier cours', 'Last price') : t('Clôture', 'Close'), quote.close, 'XOF'],
            [t('Volume de séance', 'Session volume'), quote.volume, ''],
            [ordersEnabled ? t('Liquidité restante', 'Remaining liquidity') : t('Quantité du créneau', 'Slot quantity'),
              quote.availableLiquidity ?? quote.liquidity, '']].map(([label, value, unit]) =>
              <div key={label}><dt>{label}</dt><dd>{format.format(Number(value))} {unit}</dd></div>)}
        </dl>
      </section>
      {snapshot && <VisibleChart><Suspense fallback={fallback}><Charts lang={lang} points={snapshot.history} unit="XOF" through={snapshot.historyThrough} /></Suspense></VisibleChart>}
    </>}
    {currentSnapshot && symbol && !quote && (!embedded || section==='quotes') && <p role="status">
      {issuer?.status === 'suspended' ? t('Titre suspendu, simulation indisponible.', 'Trading simulation unavailable for this suspended instrument.')
        : issuer ? t('Cotation simulée indisponible pour ce titre.', 'No simulated quote is available for this instrument.') : unavailable}
    </p>}
    {embedded && quote && !ticketAvailable && <p role="status">
      {t('Les ordres virtuels sont désactivés pour ce titre.', 'Virtual orders are disabled for this instrument.')}
    </p>}
    {portfolioEnabled && <Suspense fallback={fallback}><SimulationPortfolio lang={lang} scope={orderScope} transport={transport} /></Suspense>}
    {currentSnapshot && ordersEnabled && (!embedded || ticket && ticketAvailable) && <div id="simulation-ticket">
      {embedded && <h2 tabIndex={-1} ref={ticketHeading}>{t('Ticket d’ordre · ', 'Order ticket · ')}{symbol}</h2>}
      <Suspense fallback={fallback}><SimulationOrders lang={lang} symbol={quote?.symbol ?? ''}
        open={currentSnapshot.open && !currentSnapshot.paused && !failed && (quote?.tradable ?? true)} scope={orderScope}
        transport={transport} reviewRequired={embedded} walletPath={embedded ? url(lang,'wallet') : undefined} /></Suspense>
    </div>}
    {!portfolioEnabled && !embedded && <p className="sim-footnote">{t('Performance historique du portefeuille : indisponible.',
      'Historical portfolio performance: unavailable.')}</p>}
  </div>;
}


