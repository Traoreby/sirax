import { useEffect, useId, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { approvedMarketHistory } from '../../config/marketHistory';
import { historyRanges, historyStatistics, historyWindow, prepareMarketHistory } from '../../core/marketHistory';
import type { HistoryPoint, HistoryRange, ShareSplit } from '../../core/marketHistory';
import type { LocaleProps } from './types';
import { historyComplete } from '../../core/marketSimulation';

const labels = {
  fr: {
    title: 'Historique et évolution du titre', ranges: ['1 mois', '3 mois', '6 mois', '1 an', '3 ans', 'Historique complet'],
    range: 'Période de cotation', missing: 'Historique des cotations indisponible. Le graphique s’affichera après intégration d’une source autorisée.',
    tooShort: 'Moins de deux cotations disponibles sur cette période.', unavailable: 'Indisponible',
    close: 'Cours de clôture', published: 'Cours publié', volume: 'Volumes échangés', shares: 'actions', volumeMissing: 'Volumes indisponibles sur cette période.',
    volumeCoverage: 'Seuls les volumes publiés sont représentés, en nombre d’actions échangées à chaque séance.',
    point: 'Choisir une séance', source: 'Source des cotations', coverage: 'Historique disponible',
    adjusted: 'Cours ajustés des fractionnements sur la base de la dernière séance de la série. Les volumes sont affichés tels que publiés.',
    performance: 'Statistiques et performances',
    metrics: ['Performance sur 1 mois', 'Performance sur 3 mois', 'Performance sur 6 mois', 'Performance sur 1 an', 'Plus haut sur 52 semaines', 'Plus bas sur 52 semaines', 'Volume moyen sur 52 semaines'],
    statsNote: 'Les performances de cours excluent les dividendes. Les statistiques exigent une couverture vérifiée de la période.'
  },
  en: {
    title: 'Share price history', ranges: ['1 month', '3 months', '6 months', '1 year', '3 years', 'Full history'],
    range: 'Trading period', missing: 'Price history is unavailable. The chart will appear once an authorised source is integrated.',
    tooShort: 'Fewer than two quotes are available for this period.', unavailable: 'Unavailable',
    close: 'Closing price', published: 'Published price', volume: 'Trading volume', shares: 'shares', volumeMissing: 'Trading volumes are unavailable for this period.',
    volumeCoverage: 'Only published volumes are shown, in shares traded per session.',
    point: 'Select a trading session', source: 'Quote source', coverage: 'Available history',
    adjusted: 'Prices are adjusted for splits to the basis of the last session in the series. Volumes are shown as published.',
    performance: 'Statistics and performance',
    metrics: ['1-month return', '3-month return', '6-month return', '1-year return', '52-week high', '52-week low', 'Average volume over 52 weeks'],
    statsNote: 'Price returns exclude dividends. Statistics require verified coverage for the period.'
  }
} as const;

export function CompanyMarketHistory({ lang, symbol, splits }: LocaleProps & { symbol: string; splits: readonly ShareSplit[] }) {
  const m = labels[lang];
  const [range, setRange] = useState<HistoryRange>('1y');
  const history = approvedMarketHistory(symbol);
  const points = history ? prepareMarketHistory(history, splits) : [];
  const selected = historyWindow(points, range);
  const statistics = historyStatistics(points, history?.completeFrom);
  const formatDate = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeZone: 'UTC' });
  const number = new Intl.NumberFormat(lang, { maximumFractionDigits: 6 });
  const percent = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 2, signDisplay: 'exceptZero' });

  return <>
    <div className="sonatel-market-block market-history">
      <h3 id="company-history" tabIndex={-1}>{m.title}</h3>
      <div className="market-history-ranges" role="group" aria-label={m.range}>
        {historyRanges.map((value, index) => <button type="button" key={value} aria-pressed={range === value}
          disabled={!points.length} onClick={() => setRange(value)}>{m.ranges[index]}</button>)}
      </div>
      {points.length === 0 && <p className="market-history-placeholder" role="status">{m.missing}</p>}
      {history && points.length > 0 && <>
        {selected.length < 2 ? <p className="market-history-placeholder">{m.tooShort}</p> : <MarketPlots key={range} lang={lang} points={selected} />}
        <p className="market-history-meta">{m.coverage} · {formatDate.format(new Date(selected[0].date))} – {formatDate.format(new Date(selected[selected.length - 1].date))}</p>
        <p className="market-history-meta">{m.source} · <a className="market-company-link" href={history.source.url}>{history.source.name}</a></p>
        {(history.priceBasis === 'split-adjusted' || points.some(point => point.publishedClose !== undefined)) && <p className="market-history-meta">{m.adjusted}</p>}
      </>}
    </div>
    <div className="sonatel-market-block">
      <h3>{m.performance}</h3>
      <p>{m.statsNote}</p>
      <dl className="sonatel-market-performance">
        {m.metrics.map((label, index) => {
          const value = statistics[index];
          const suffix = index === 6 ? m.shares : 'XOF';
          return <div key={label}><dt>{label}</dt><dd>{value === undefined ? m.unavailable : index < 4 ? percent.format(value) : `${number.format(value)} ${suffix}`}</dd></div>;
        })}
      </dl>
    </div>
  </>;
}

export function MarketPlots({ lang, points, simulationUnit }: LocaleProps & {
  points: readonly HistoryPoint[]; simulationUnit?: 'XOF' | 'points';
}) {
  const m = labels[lang];
  const unit = simulationUnit ?? 'XOF';
  const closeLabel = simulationUnit === 'points' ? (lang === 'fr' ? 'Composite simulé' : 'Simulated Composite') : m.close;
  const [index, setIndex] = useState(points.length - 1);
  const point = points[Math.min(index, points.length - 1)];
  const gradientId = useId();
  const chart = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);
  useEffect(() => {
    const node = chart.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, Math.floor(entry.contentRect.width))));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const formatDate = new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' });
  const tickDate = new Intl.DateTimeFormat(lang, { month: 'short', year: '2-digit', day: 'numeric', timeZone: 'UTC' });
  const number = new Intl.NumberFormat(lang, { maximumFractionDigits: 10 });
  const axisNumber = new Intl.NumberFormat(lang, { maximumFractionDigits: 2, notation: 'compact' });
  const high = Math.max(...points.map(entry => entry.close));
  const low = Math.min(...points.map(entry => entry.close));
  const padding = (high - low || Math.max(high * 0.02, 0.01)) * 0.1;
  const priceMin = Math.max(0, low - padding);
  const priceMax = high + padding;
  const volumeMax = Math.max(1, ...points.map(entry => entry.volume ?? 0));
  const hasVolume = points.some(entry => entry.volume !== undefined);
  const firstTime = Date.parse(points[0].date);
  const timeSpan = Math.max(1, Date.parse(points[points.length - 1].date) - firstTime);
  const left = 53;
  const right = width - 16;
  const top = 18;
  const x = (entry: HistoryPoint) => left + (Date.parse(entry.date) - firstTime) / timeSpan * (right - left);
  const ticks = width >= 440 && points.length > 2 ? [0, Math.floor(points.length / 2), points.length - 1] : [0, points.length - 1];
  const segments: HistoryPoint[][] = [[]];
  for (const entry of points) {
    const last = segments[segments.length - 1];
    if (simulationUnit && last.length && !historyComplete([last[last.length - 1].date, entry.date], 2)) segments.push([entry]);
    else last.push(entry);
  }

  function pick(event: PointerEvent<SVGSVGElement>) {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return;
    const local = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    if (local.x < left || local.x > right) return;
    const best = points.reduce((candidate, entry, position) =>
      Math.abs(x(entry) - local.x) < Math.abs(x(points[candidate]) - local.x) ? position : candidate, 0);
    setIndex(best);
  }

  function plot(kind: 'close' | 'volume') {
    const isPrice = kind === 'close';
    const height = isPrice ? 240 : 120;
    const bottom = height - 27;
    const y = (value: number, min: number, max: number) => bottom - (value - min) / (max - min) * (bottom - top);
    const min = isPrice ? priceMin : 0;
    const max = isPrice ? priceMax : volumeMax;
    const caption = isPrice ? `${closeLabel} · ${unit}` : `${m.volume} · ${m.shares}`;
    const barWidth = Math.max(0.8, Math.min(24, (right - left) / points.length * 0.65));
    return <figure className="market-history-plot">
      <figcaption><span className={isPrice ? "chart-legend-price" : "chart-legend-volume"} aria-hidden="true" />{caption}</figcaption>
      <svg className={isPrice ? "chart-price-plot" : "chart-volume-plot"} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={caption} onPointerMove={pick} onPointerDown={pick}>
        {isPrice && <defs><linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="currentColor" stopOpacity=".25" /><stop offset="100%" stopColor="currentColor" stopOpacity=".02" /></linearGradient></defs>}
        {(isPrice ? [0,.25,.5,.75,1] : [0,.5,1]).map(tick => min + (max - min) * tick).map(value => <g key={value}>
          <line x1={left - 4} x2={right + 4} y1={y(value, min, max)} y2={y(value, min, max)} className="market-history-gridline" />
          <text x={left - 9} y={y(value, min, max) + 4} textAnchor="end">{axisNumber.format(value)}</text>
        </g>)}
        {isPrice ? segments.map(segment => segment.length > 1
          ? <g key={segment[0].date}>
            <polygon fill={`url(#${gradientId})`} points={`${x(segment[0])},${bottom} ${segment.map(entry => `${x(entry)},${y(entry.close,min,max)}`).join(" ")} ${x(segment[segment.length-1])},${bottom}`} />
            <polyline className="market-history-line" points={segment.map(entry => `${x(entry)},${y(entry.close, min, max)}`).join(" ")} />
          </g>
          : <circle key={segment[0].date} cx={x(segment[0])} cy={y(segment[0].close, min, max)} r="3" />)
          : points.map(entry => entry.volume === undefined ? null : <rect key={entry.date} x={x(entry) - barWidth / 2} y={y(entry.volume, min, max)}
            width={barWidth} height={bottom - y(entry.volume, min, max)} rx="2" className="market-history-bar" data-selected={entry.date===point.date} />)}
        <line x1={x(point)} x2={x(point)} y1={top} y2={bottom} className="market-history-cursor" />
        {isPrice && <circle cx={x(point)} cy={y(point.close, min, max)} r="4.5" className="chart-selected-point" />}
        {ticks.map(tick => <text key={tick} x={x(points[tick])} y={height - 6} textAnchor={tick === 0 ? 'start' : tick === points.length - 1 ? 'end' : 'middle'}>
          {tickDate.format(new Date(points[tick].date))}
        </text>)}
      </svg>
    </figure>;
  }

  const selectedDate = formatDate.format(new Date(point.date));
  return <div ref={chart} className="market-history-plots">
    <p className="market-history-readout"><strong>{selectedDate}</strong> · {closeLabel} {number.format(point.close)} {unit}
      {point.publishedClose !== undefined && <> · {m.published} {number.format(point.publishedClose)} XOF</>}
      {simulationUnit !== 'points' && <> · {m.volume} {point.volume === undefined ? m.unavailable : `${number.format(point.volume)} ${m.shares}`}</>}
    </p>
    {plot('close')}
    {hasVolume ? <>{plot('volume')}<p className="market-history-meta">{simulationUnit
      ? lang === 'fr' ? 'Somme des quantités simulées par créneau.' : 'Total simulated quantities across time slots.'
      : m.volumeCoverage}</p></> : !simulationUnit && <p className="market-history-meta">{m.volumeMissing}</p>}
    <label className="market-history-session">
      {m.point}<input type="range" min="0" max={points.length - 1} value={index}
        aria-valuetext={`${selectedDate} · ${number.format(point.close)} ${unit}`} onChange={event => setIndex(Number(event.currentTarget.value))} />
    </label>
  </div>;
}
