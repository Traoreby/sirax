import { useEffect, useState } from 'react';
import type { Locale } from '../../../content';
import type { HistoryPoint } from '../../../core/marketHistory';
import { historyComplete } from '../../../core/marketSimulation';
import type { SimulationTransport } from '../../simulationServices';
import { MarketPlots } from '../companyMarketHistory';
import type { SimulationSnapshot } from '../../../../supabase/brvm-simulation/integration/store';
import { SimulationOrders } from './orders-ui';
import { SimulationPortfolio } from './portfolio-ui';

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

export function SimulationMarket({ lang, symbol, rootPath, companyPath = rootPath, otherPath, orderScope, transport = fetch, ordersEnabled = true,
  portfolioEnabled = true, embedded = false }: { lang: Locale; symbol: string; rootPath: string; companyPath?: string; otherPath: string;
  orderScope: string; transport?: SimulationTransport; ordersEnabled?: boolean; portfolioEnabled?: boolean; embedded?: boolean }) {
  const intl = lang === 'fr' ? 'fr-FR' : 'en-GB';
  const t = labels(lang);
  const query = symbol ? '?symbol=' + encodeURIComponent(symbol) : '';
  const format = new Intl.NumberFormat(intl, { maximumFractionDigits: 2 });
  const signed = new Intl.NumberFormat(intl, { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
  const dateTime = new Intl.DateTimeFormat(intl, { dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC' });
  const unavailable = t('Données indisponibles', 'Data unavailable');
  const [snapshot, setSnapshot] = useState<SimulationSnapshot>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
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
        if (!controller.signal.aborted) timer = setTimeout(load, 2500);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [transport, query]);
  const quote = snapshot?.equities.find(row => row.symbol === symbol);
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
      <h1 id="simulation-heading" tabIndex={-1}>{symbol ? (quote?.name ?? symbol) : t('Marché simulé', 'Simulated market')}</h1>
      {symbol && <a href={rootPath}>{t('Retour au marché simulé', 'Back to the simulated market')}</a>}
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
    {snapshot && !symbol && <>
      <section className="sim-index-grid">
        <article className="wallet-card"><h2>{t('Composite simulé', 'Simulated Composite')}</h2>
          <strong className="sim-number">{format.format(snapshot.composite)} pts</strong>
          <p>{snapshot.equities.length} {t('titre(s) couvert(s)', 'covered instrument(s)')}</p></article>
        <article className="wallet-card"><h2>BRVM 30</h2><p>{unavailable}</p></article>
        <article className="wallet-card"><h2>BRVM Prestige</h2><p>{unavailable}</p></article>
      </section>
      <section className="wallet-card">
        <h2>{t('Catalogue', 'Listings')}</h2>
        <div className="table-scroll" role="region" tabIndex={0} aria-label={t('Catalogue des titres', 'Listed instruments')}>
          <table className="sim-table"><thead><tr>
            <th scope="col">{t('Société', 'Company')}</th><th scope="col">{t('Dernier cours', 'Last price')}</th>
            <th scope="col">{t('Variation', 'Change')}</th><th scope="col">{t('Volume de séance', 'Session volume')}</th>
            <th scope="col">{ordersEnabled ? t('Liquidité restante', 'Remaining liquidity') : t('Quantité du créneau', 'Slot quantity')}</th>
          </tr></thead><tbody>{snapshot.equities.map(equity => <tr key={equity.symbol}>
            <th scope="row"><a href={companyPath + '?symbol=' + encodeURIComponent(equity.symbol)}>{equity.name} · {equity.symbol}</a></th>
            <td>{format.format(equity.close)} XOF</td>
            <td className={equity.change > 0 ? 'sim-up' : equity.change < 0 ? 'sim-down' : undefined}>
              {signed.format(equity.change)} XOF · {signed.format(equity.changePercent)} %</td>
            <td>{format.format(equity.volume)}</td><td>{format.format(equity.availableLiquidity ?? equity.liquidity)}</td>
          </tr>)}</tbody></table>
        </div>
      </section>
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
    {snapshot && quote && <>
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
    {snapshot && symbol && !quote && <p>{unavailable}</p>}
    {portfolioEnabled && <SimulationPortfolio lang={lang} scope={orderScope} transport={transport} />}
    {snapshot && ordersEnabled && (!embedded || quote) && <SimulationOrders lang={lang} symbol={quote?.symbol ?? ''} open={snapshot.open && !snapshot.paused && !failed && (quote?.tradable ?? true)} scope={orderScope} transport={transport} />}
    {!portfolioEnabled && !embedded && <p className="sim-footnote">{t('Performance historique du portefeuille : indisponible.',
      'Historical portfolio performance: unavailable.')}</p>}
  </div>;
}


