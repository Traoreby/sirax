import { useState } from 'react';
import { SimulationPortfolio } from './simulation/portfolio-ui';
import type { SimulationServices } from '../simulationServices';
import type { MouseEventHandler, ReactNode, Ref } from 'react';
import { url } from '../../content';
import { companyProfile } from '../../config/marketCompanies';
import type { WalletSnapshot } from '../../core/wallet';
import { listedEquityValuation } from '../../core/walletPositions';
import { companyUrl } from '../companyRoute';
import { portfolioCategories, portfolioCategoryHash } from '../portfolioRoute';
import type { PortfolioCategory } from '../portfolioRoute';
import { Button, Icon } from './shared';
import type { IconName } from './shared';
import type { LocaleProps } from './types';

const messages = {
  fr: {
    title: 'Mon portefeuille', back: 'Retour à Mon portefeuille', summary: 'Récapitulatif',
    instruments: 'Catégories d’investissement', addFunds: 'Ajouter un apport', dashboard: 'Retour au tableau de bord',
    noWallet: 'Créez votre portefeuille depuis le tableau de bord pour consulter vos espèces et vos positions.',
    positionsUnavailable: 'Positions indisponibles', trackingUnavailable: 'Suivi non disponible',
    unsupported: 'Le suivi de cette catégorie n’est pas encore pris en charge.',
    equityUnavailable: 'Le relevé des positions en actions cotées n’est pas encore disponible.',
    pricesMissing: 'La valorisation totale est indisponible tant qu’un cours de clôture vérifié manque.',
    summaryNote: 'Un tiret indique une valeur indisponible.',
    noEquities: 'Vous ne détenez actuellement aucune action cotée dans votre portefeuille.',
    explore: 'Découvrir les sociétés cotées', cash: 'Espèces', holdings: 'Positions détenues',
    tiles: ['Actions', 'Obligations', 'OPCVM', 'Total titres', 'Titres dénoués', 'Titres réservés', 'Disponible', 'Total espèces'],
    categories: ['Actions cotées', 'Obligations cotées', 'Actions non cotées', 'Obligations non cotées', 'OPCVM'],
    count: (value: number) => `${value} ${value > 1 ? 'instruments' : 'instrument'}`,
    metrics: ['Valeur totale', 'Coût total', 'Plus-value / Moins-value', 'Variation (%)'],
    columns: ['Titre', 'Stock', 'Quantité', 'CMP', 'Prix', 'Valeur'],
    costNote: 'Le CMP est le coût d’acquisition restant divisé par la quantité détenue, arrondi au XOF le plus proche pour l’affichage.'
  },
  en: {
    title: 'My portfolio', back: 'Back to My portfolio', summary: 'Overview',
    instruments: 'Investment categories', addFunds: 'Add virtual funds', dashboard: 'Back to the dashboard',
    noWallet: 'Create your portfolio from the dashboard to view your cash and holdings.',
    positionsUnavailable: 'Holdings unavailable', trackingUnavailable: 'Tracking unavailable',
    unsupported: 'Tracking for this category is not yet supported.',
    equityUnavailable: 'The listed equity holdings statement is not yet available.',
    pricesMissing: 'Total market value is unavailable while any verified closing price is missing.',
    summaryNote: 'A dash indicates an unavailable value.',
    noEquities: 'You currently hold no listed shares in your portfolio.',
    explore: 'Explore listed companies', cash: 'Cash', holdings: 'Holdings',
    tiles: ['Equities', 'Bonds', 'Funds', 'Total securities', 'Settled securities', 'Reserved securities', 'Available cash', 'Total cash'],
    categories: ['Listed equities', 'Listed bonds', 'Unlisted equities', 'Unlisted bonds', 'Investment funds'],
    count: (value: number) => `${value} ${value === 1 ? 'instrument' : 'instruments'}`,
    metrics: ['Total value', 'Total cost', 'Gain / Loss', 'Change (%)'],
    columns: ['Company', 'Ticker', 'Quantity', 'Average cost', 'Price', 'Value'],
    costNote: 'Average cost is the remaining acquisition cost divided by shares held, rounded to the nearest XOF for display.'
  }
};

const icons: readonly IconName[] = ['chart', 'coins', 'target', 'book', 'layers'];

function formatChange(lang: LocaleProps['lang'], value: bigint | null) {
  if (value === null) return '—';
  const absolute = value < 0n ? -value : value;
  const integer = new Intl.NumberFormat(lang).format(absolute / 100n);
  const fraction = String(absolute % 100n).padStart(2, '0');
  return new Intl.NumberFormat(lang, { style: 'percent', minimumFractionDigits: 2, signDisplay: 'exceptZero' })
    .formatToParts(value < 0n ? -1 : value > 0n ? 1 : 0)
    .map(part => part.type === 'integer' ? integer : part.type === 'fraction' ? fraction : part.value).join('');
}

export function PortfolioPositions({ lang, category, snapshot, status, heading, busy, openSettings, simulation }: LocaleProps & {
  category?: PortfolioCategory; snapshot: WalletSnapshot | undefined; status: ReactNode;
  simulation?: { service: SimulationServices; scope: string };
  heading: Ref<HTMLHeadingElement>; busy: boolean; openSettings: MouseEventHandler<HTMLButtonElement>;
}) {
  const m = messages[lang];
  const [simulationTotals,setSimulationTotals] = useState<{count:number;value:string|null}>();
  const title = category ? m.categories[portfolioCategories.indexOf(category)] : m.title;
  const valuation = snapshot?.listedEquities && listedEquityValuation(snapshot.listedEquities);
  const currency = new Intl.NumberFormat(lang, { style: 'currency', currency: 'XOF', currencyDisplay: 'code' });
  const xof = (value: bigint | string | null | undefined) => value == null ? '—' : currency.format(BigInt(value));
  const formatQuantity = new Intl.NumberFormat(lang);
  const formatDate = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeZone: 'UTC' });
  // This ledger has one cash balance and no reserved cash; securities totals require complete coverage.
  const summary = [undefined, undefined, undefined, undefined, undefined, undefined, snapshot?.balance, snapshot?.balance];

  return <div className="portfolio-positions-page">
    {category && <a className="wallet-inline-link portfolio-positions-back" href="#positions"><Icon name="arrow" />{m.back}</a>}
    <div className="wallet-heading"><h1 ref={heading} id="portfolio-positions-heading" tabIndex={-1}>{title}</h1></div>
    {status}
    {snapshot === null && <div className="wallet-card portfolio-positions-empty"><p>{m.noWallet}</p>
      <a className="wallet-inline-link" href="#dashboard">{m.dashboard}<Icon name="arrow" /></a>
    </div>}
    {(snapshot || snapshot === undefined && simulation && category === undefined) && (category === undefined ? <>
      <section className="wallet-card portfolio-summary" aria-labelledby="portfolio-summary">
        <div className="portfolio-summary-head">
          <h2 id="portfolio-summary">{m.summary}</h2>
          <Button className="wallet-add-funds" kind="quiet" icon="coins" disabled={busy || !snapshot} onClick={openSettings}>{m.addFunds}</Button>
        </div>
        {!simulation && <><dl className="wallet-position-tiles portfolio-summary-tiles">{m.tiles.map((label, index) => <div key={label}
          className={index >= 6 ? 'portfolio-cash-tile' : undefined}>
          <dt>{label}</dt><dd>{xof(summary[index])}</dd>
        </div>)}</dl>
        <p className="portfolio-positions-note">{m.summaryNote}</p></>}
      </section>
      {simulation && <SimulationPortfolio key={simulation.scope} lang={lang} scope={simulation.scope}
        transport={simulation.service.request} view="overview" onRead={setSimulationTotals} />}
      <section className="portfolio-instruments" aria-labelledby="portfolio-instruments">
        <h2 id="portfolio-instruments">{m.instruments}</h2>
        <ul>{portfolioCategories.map((item, index) => {
          const listed = item === 'listed-equities';
          const data = listed ? valuation : undefined;
          const simulated = listed && simulation ? simulationTotals : undefined;
          return <li key={item}><a href={portfolioCategoryHash(item)}>
            <span className="portfolio-instrument-icon" data-instrument={item}><Icon name={icons[index]} /></span>
            <span><strong>{m.categories[index]}</strong><small>{simulated ? m.count(simulated.count) : data ? m.count(data.positions.length)
              : listed ? m.positionsUnavailable : m.trackingUnavailable}</small></span>
            <span className="portfolio-instrument-value">{xof(simulated ? simulated.value : data?.value)}</span><Icon name="chevron" />
          </a></li>;
        })}</ul>
      </section>
    </> : category === 'listed-equities' ? <>
      <dl className="wallet-position-tiles portfolio-summary-tiles portfolio-equity-metrics">
        {[xof(valuation?.value), xof(valuation?.cost), xof(valuation?.gain), formatChange(lang, valuation?.changeBasisPoints ?? null)]
          .map((value, index) => <div key={m.metrics[index]}><dt>{m.metrics[index]}</dt>
            <dd data-direction={index > 1 && valuation?.gain ? valuation.gain > 0n ? 'up' : 'down' : undefined}>{value}</dd>
          </div>)}
      </dl>
      <section className="wallet-card" aria-labelledby="portfolio-holdings">
        <h2 id="portfolio-holdings">{m.holdings}</h2>
        {!valuation?.positions.length ? <div className="portfolio-positions-empty">
          <p>{valuation ? m.noEquities : m.equityUnavailable}</p>
          <a className="wallet-inline-link" href={url(lang, 'market')}>{m.explore}<Icon name="arrow" /></a>
        </div> : <>
          {valuation.value === null && <p>{m.pricesMissing}</p>}
          <div className="table-scroll portfolio-holdings-table" tabIndex={0} role="region" aria-label={m.holdings}><table>
            <thead><tr>{m.columns.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{valuation.positions.map(position => <tr key={position.symbol}>
              <th scope="row">{companyProfile(position.symbol)
                ? <a href={companyUrl(lang, position.symbol)}>{position.name}</a> : position.name}</th>
              <td>{position.symbol}</td><td>{formatQuantity.format(BigInt(position.quantity))}</td>
              <td>{xof(position.averageCost)}</td><td>{xof(position.close?.amountXof)}{position.close &&
                <time dateTime={position.close.date}>{formatDate.format(new Date(position.close.date + 'T00:00:00Z'))}</time>}</td>
              <td>{xof(position.value)}</td>
            </tr>)}</tbody>
          </table></div>
          <p className="portfolio-positions-note">{m.costNote}</p>
        </>}
      </section>
    </> : <section className="wallet-card portfolio-positions-empty" aria-labelledby="portfolio-holdings">
      <h2 id="portfolio-holdings">{m.holdings}</h2><p>{m.unsupported}</p>
    </section>)}
  </div>;
}
