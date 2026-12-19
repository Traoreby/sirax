import { useEffect, useState } from 'react';
import type { Locale } from '../../../content';
import type { HistoryPoint } from '../../../core/marketHistory';
import { historyComplete } from '../../../core/marketSimulation';
import { MarketPlots } from '../companyMarketHistory';
import type { SimulationSnapshot } from '../../../../supabase/brvm-simulation/integration/store';
import { simulationPollMs } from '../../simulationServices';
import type { SimulationTransport } from '../../simulationServices';

type HistorySeries = Pick<SimulationSnapshot, 'history' | 'compositeHistory' | 'historyThrough'>;
export type SimulationHistoryCache = Map<string, {data: HistorySeries; receivedAt: number}>;

export default function Charts({ lang, points, unit, through }: { lang: Locale; points: readonly HistoryPoint[]; unit: 'XOF' | 'points'; through: string }) {
  const t = (fr: string, en: string) => lang === 'fr' ? fr : en;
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

export function HistoryChart({lang, symbol, transport, cache, cacheKey}: {
  lang: Locale; symbol?: string; transport: SimulationTransport; cache?: SimulationHistoryCache; cacheKey?: string;
}) {
  const fr = lang === 'fr';
  const [series, setSeries] = useState<HistorySeries>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    const cached = cacheKey ? cache?.get(cacheKey) : undefined;
    if (cached && Date.now() - cached.receivedAt < simulationPollMs && !attempt) {
      setSeries(cached.data);
      return () => controller.abort();
    }
    const params = new URLSearchParams({view:'history'});
    if (symbol) params.set('symbol', symbol);
    void transport('/api/simulation?' + params, {
      cache:'no-store', signal:AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)])
    }).then(response => {
      if (response.status === 401 || response.status === 403) cache?.clear();
      if (!response.ok) throw new Error('history_unavailable');
      return response.json();
    }).then(data => {
      if (!controller.signal.aborted) {
        if (cacheKey) cache?.set(cacheKey, {data, receivedAt:Date.now()});
        setSeries(data);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [symbol, transport, attempt, cache, cacheKey]);
  if (series) return <Charts lang={lang} points={symbol ? series.history : series.compositeHistory}
    unit={symbol ? 'XOF' : 'points'} through={series.historyThrough} />;
  return <section className="wallet-card sim-chart">
    <p role="status">{failed ? (fr ? 'Historique temporairement indisponible.' : 'History temporarily unavailable.')
      : (fr ? 'Chargement de l’historique…' : 'Loading history…')}</p>
    {failed && <button type="button" className="button outline" onClick={() => setAttempt(value => value + 1)}>
      {fr ? 'Réessayer' : 'Try again'}</button>}
  </section>;
}

export function SimulationMarketActivity({lang, snapshot, companyPath, transport, historyCache}: {
  lang: Locale; snapshot: SimulationSnapshot; companyPath: string; transport: SimulationTransport; historyCache?: SimulationHistoryCache;
}) {
  const fr = lang === 'fr';
  const format = new Intl.NumberFormat(fr ? 'fr-FR' : 'en-GB', {maximumFractionDigits:2, signDisplay:'exceptZero'});
  const ranked = [...snapshot.equities].sort((left, right) => right.changePercent - left.changePercent || left.symbol.localeCompare(right.symbol));
  const movements = [
    { title: fr ? 'Hausses simulées' : 'Simulated gainers', rows: ranked.filter(row => row.changePercent > 0).slice(0, 5) },
    { title: fr ? 'Baisses simulées' : 'Simulated decliners', rows: ranked.filter(row => row.changePercent < 0).reverse().slice(0, 5) }
  ];
  return <>
    <section className="sim-ranking">{movements.map(({title, rows}) => <article className="wallet-card" key={title}>
      <h2>{title}</h2>
      {rows.length ? <ul>{rows.map(row => <li key={row.symbol}>
        <a href={companyPath + '?symbol=' + encodeURIComponent(row.symbol)}>{row.name} · {row.symbol}</a>
        {' · '}{format.format(row.changePercent)} %
      </li>)}</ul> : <p>{fr ? 'Aucun titre dans ce classement.' : 'No instruments in this ranking.'}</p>}
    </article>)}</section>
    {snapshot.universeVersion > 1 && <p className="muted">{fr ? 'Le graphique couvre la composition actuelle du Composite simulé.'
      : 'The chart covers the current composition of the simulated Composite.'}</p>}
    <HistoryChart key={snapshot.historyThrough + ':' + snapshot.universeVersion} lang={lang} transport={transport}
      cache={historyCache} cacheKey={'composite:' + snapshot.historyThrough + ':' + snapshot.universeVersion} />
  </>;
}
