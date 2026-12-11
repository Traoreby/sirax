import { useEffect, useState } from 'react';
import type { Locale } from '../../../content';
import { url } from '../../../content';
import { companyProfile } from '../../../config/marketCompanies';
import type { HistoryPoint } from '../../../core/marketHistory';
import type { CatalogueIssuer, MarketServices } from '../../../core/market';
import { historyComplete } from '../../../core/marketSimulation';
import type { SimulationTransport } from '../../simulationServices';
import { MarketPlots } from '../companyMarketHistory';
import { CatalogueOverview, SonatelOverview } from '../companyPage';
import { CompanyFinancials } from '../companyFinancials';
import { CompanyDocuments } from '../companyDocuments';
import type { SimulationSnapshot } from '../../../../supabase/brvm-simulation/integration/store';
import { SimulationOrders } from './orders-ui';
import { SimulationPortfolio } from './portfolio-ui';
import { SimulationCatalogue } from './catalogue';
import { hostedSimulation } from '../../../config/publicSupabase';
import { canPollSimulation, simulationPollMs } from '../../simulationServices';

const labels = (lang: Locale) => (fr: string, en: string) => lang === 'fr' ? fr : en;
function Charts({ lang, points, unit, through }: { lang: Locale; points: readonly HistoryPoint[]; unit: 'XOF' | 'points'; through: string }) {
  const t = labels(lang);
  const unavailable = t('Données indisponibles', 'Data unavailable');
  const signed = new Intl.NumberFormat(lang, { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
  const [sessions, setSessions] = useState(30);
  const visible = points.slice(-sessions);
  const complete = historyComplete(points.map(point => point.date), sessions, through);
  const movement = complete ? (visible[visible.length - 1].close / visible[0].close - 1) * 100 : null;
  return <section className="wallet-card sim-chart">
    <h2>{unit === 'points' ? t('Historique du Composite simulé', 'Simulated Composite history')
      : t('Historique des clôtures simulées', 'Simulated closing prices')}</h2>
    <div className="market-history-ranges" role="group" aria-label={t('Période', 'Period')}>
      {[5, 10, 30].map(count => <button key={count} type="button" aria-pressed={sessions === count}
        onClick={() => setSessions(count)}>{count} {t('séances', 'sessions')}</button>)}
    </div>
    <p>{t('Variation du cours sur la période', 'Price change over the period')} · <strong>
      {movement === null ? unavailable : signed.format(movement) + ' %'}</strong></p>
    {!complete && <p className="market-history-meta">{t('Couverture insuffisante ou séance manquante sur la période.',
      'Insufficient coverage or missing sessions in this period.')}</p>}
    {visible.length < 2 ? <p>{unavailable}</p> : <MarketPlots key={sessions + '|' + visible[visible.length - 1].date}
      lang={lang} points={visible} simulationUnit={unit} />}
  </section>;
}

export function SimulationMarket({ lang, symbol, rootPath, companyPath = rootPath, otherPath, orderScope, transport = fetch, market, ordersEnabled = true,
  portfolioEnabled = true, embedded = false }: { lang: Locale; symbol: string; rootPath: string; companyPath?: string; otherPath: string;
  orderScope: string; transport?: SimulationTransport; market?: MarketServices; ordersEnabled?: boolean; portfolioEnabled?: boolean; embedded?: boolean }) {
  const intl = lang === 'fr' ? 'fr-FR' : 'en-GB';
  const t = labels(lang);
  const query = symbol ? '?symbol=' + encodeURIComponent(symbol) : '';
  const format = new Intl.NumberFormat(intl, { maximumFractionDigits: 2 });
  const signed = new Intl.NumberFormat(intl, { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
  const dateTime = new Intl.DateTimeFormat(intl, { dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC' });
  const unavailable = t('Données indisponibles', 'Data unavailable');
  const [snapshot, setSnapshot] = useState<SimulationSnapshot>();
  const [failed, setFailed] = useState(false);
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
    async function load() {
      try {
        if (!canPollSimulation()) return;
        const response = await transport('/api/simulation' + query, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('unavailable');
        const data = await response.json() as SimulationSnapshot;
        if (!controller.signal.aborted) {
          setSnapshot(data);
          setFailed(false);
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, simulationPollMs);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [transport, query]);
  const quote = snapshot?.equities.find(row => row.symbol === symbol);
  const issuer = issuers.find(row => row.symbol === symbol);
  const company = companyProfile(symbol);
  const name = issuer?.name ?? quote?.name ?? company?.name ?? symbol;
  const ticketAvailable = quote?.tradable === true && (!issuer || issuer.status === 'listed');
  const ranked = [...(snapshot?.equities ?? [])]
    .sort((left, right) => right.changePercent - left.changePercent || left.symbol.localeCompare(right.symbol));
  const movements = [
    { title: t('Hausses simulées', 'Simulated gainers'), rows: ranked.filter(row => row.changePercent > 0) },
    { title: t('Baisses simulées', 'Simulated decliners'), rows: ranked.filter(row => row.changePercent < 0).reverse() }
  ];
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
      {symbol && <a href={rootPath}>{t('Retour au marché simulé', 'Back to the simulated market')}</a>}
      {embedded && ticketAvailable && <a className="button outline" href="#simulation-orders">{t('Acheter ou vendre virtuellement', 'Buy or sell virtually')}</a>}
    </div>
    {failed && <p role="alert">{unavailable}</p>}
    {!snapshot && !failed && <p role="status">{t('Chargement du marché simulé…', 'Loading simulated market…')}</p>}
    {snapshot && <div className="wallet-ticker sim-ticker">
      <strong>{snapshot.paused ? t('Simulation suspendue','Simulation paused') :
        snapshot.open ? t('Séance ouverte', 'Session open') : t('Séance clôturée', 'Session closed')}</strong>
      <span>{t('Horloge simulée', 'Simulated clock')} · {dateTime.format(new Date(snapshot.now))} UTC</span>
      <span>{t('Dernière cotation simulée', 'Last simulated quote')} · {dateTime.format(new Date(snapshot.quotesAt))} UTC</span>
      {failed && <span>{t('Dernier état reçu', 'Last received snapshot')}</span>}
    </div>}
    {snapshot && !symbol &&
      <section className="sim-index-grid">
        <article className="wallet-card"><h2>{t('Composite simulé', 'Simulated Composite')}</h2>
          <strong className="sim-number">{format.format(snapshot.composite)} pts</strong>
          <p>{snapshot.equities.length} {t('titre(s) couvert(s)', 'covered instrument(s)')}</p></article>
        <article className="wallet-card"><h2>BRVM 30</h2><p>{unavailable}</p></article>
        <article className="wallet-card"><h2>BRVM Prestige</h2><p>{unavailable}</p></article>
      </section>}
    {!symbol && (snapshot || issuers.length>0 || catalogueFailed) &&
      <SimulationCatalogue lang={lang} issuers={issuers} equities={snapshot?.equities ?? []} companyPath={companyPath} failed={catalogueFailed} />}
    {snapshot && !symbol && <>
      <section className="sim-ranking">
        {movements.map(({ title, rows }) => <article className="wallet-card" key={title}>
          <h2>{title}</h2>
          {rows.length ? <ul>{rows.slice(0, 5).map(row => <li key={row.symbol}>
            <a href={companyPath + '?symbol=' + encodeURIComponent(row.symbol)}>{row.name} · {row.symbol}</a>
            {' · '}{signed.format(row.changePercent)} %
          </li>)}</ul> : <p>{t('Aucun titre couvert', 'No covered instruments')}</p>}
          <p className="market-history-meta">{t('Titres couverts par la simulation', 'Instruments covered by the simulation')} · {snapshot.equities.length}</p>
        </article>)}
      </section>
      {snapshot.universeVersion > 1 && <p className="muted">{t(
        'Le graphique couvre la composition actuelle du Composite simulé.',
        'The chart covers the current composition of the simulated Composite.'
      )}</p>}
      <Charts lang={lang} points={snapshot.compositeHistory} unit="points" through={snapshot.historyThrough} />
    </>}
    {embedded && symbol && (issuer || company || quote) && <>
      <nav className="market-history-ranges" aria-label={t('Rubriques de la société', 'Company sections')}>
        {([['overview',t('Présentation', 'Overview')],['quotes',t('Informations boursières simulées', 'Simulated market data')],
          ['financials',t('Informations financières', 'Financial information')],['documents',t('Documents officiels', 'Official documents')]] as const)
          .map(([key,label])=><button key={key} type="button" aria-pressed={section===key} onClick={()=>setSection(key)}>{label}</button>)}
      </nav>
      {section==='overview' && (company ? <SonatelOverview lang={lang} profile={company} />
        : issuer ? <CatalogueOverview lang={lang} issuer={issuer} /> : <p>{unavailable}</p>)}
      {section==='financials' && <CompanyFinancials lang={lang} symbol={symbol} />}
      {section==='documents' && <CompanyDocuments lang={lang} symbol={symbol} company={name}
        archive={company?.sources.reports} loadArchive={issuer ? market?.companyArchive : undefined} />}
    </>}
    {snapshot && quote && (!embedded || section==='quotes') && <>
      <section className="wallet-card">
        <h2>{quote.symbol} · {quote.date}</h2>
        <p>{t('Variation de séance', 'Session change')} · {signed.format(quote.change)} XOF · {signed.format(quote.changePercent)} %</p>
        <dl className="sim-quote-grid">
          {[[t('Ouverture', 'Open'), quote.open, 'XOF'], [t('Plus haut', 'High'), quote.high, 'XOF'],
            [t('Plus bas', 'Low'), quote.low, 'XOF'], [snapshot.open ? t('Dernier cours', 'Last price') : t('Clôture', 'Close'), quote.close, 'XOF'],
            [t('Volume de séance', 'Session volume'), quote.volume, ''],
            [ordersEnabled ? t('Liquidité restante', 'Remaining liquidity') : t('Quantité du créneau', 'Slot quantity'),
              quote.availableLiquidity ?? quote.liquidity, '']].map(([label, value, unit]) =>
              <div key={label}><dt>{label}</dt><dd>{format.format(Number(value))} {unit}</dd></div>)}
        </dl>
      </section>
      <Charts lang={lang} points={snapshot.history} unit="XOF" through={snapshot.historyThrough} />
    </>}
    {snapshot && symbol && !quote && (!embedded || section==='quotes') && <p role="status">
      {issuer?.status === 'suspended' ? t('Titre suspendu, simulation indisponible.', 'Trading simulation unavailable for this suspended instrument.')
        : issuer ? t('Cotation simulée indisponible pour ce titre.', 'No simulated quote is available for this instrument.') : unavailable}
    </p>}
    {embedded && quote && !ticketAvailable && <p role="status">
      {t('Les ordres virtuels sont désactivés pour ce titre.', 'Virtual orders are disabled for this instrument.')}
    </p>}
    {portfolioEnabled && <SimulationPortfolio lang={lang} scope={orderScope} transport={transport} />}
    {snapshot && ordersEnabled && (!embedded || ticketAvailable) && <SimulationOrders lang={lang} symbol={quote?.symbol ?? ''}
      open={snapshot.open && !snapshot.paused && !failed && (quote?.tradable ?? true)} scope={orderScope}
      transport={transport} reviewRequired={embedded} walletPath={embedded ? url(lang,'wallet') : undefined} />}
    {!portfolioEnabled && !embedded && <p className="sim-footnote">{t('Performance historique du portefeuille : indisponible.',
      'Historical portfolio performance: unavailable.')}</p>}
  </div>;
}


