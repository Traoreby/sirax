import { useRef } from 'react';
import { url } from '../../content';
import type { LocaleProps } from './types';

export type PortfolioHolding = {
  symbol: string; name: string; quantity: string; pru: string; price: string;
  value: string; gain: string; direction?: 'up' | 'down'; cost: string; date?: string; href?: string; sellHref?: string;
};

export function PortfolioOverview({lang, total, gain, gainDirection, performance, performanceAsOf, cash, reserved, totalCash, securities, count, positions, asOf, partial, simulated}: LocaleProps & {
  total: string; gain: string; gainDirection?: 'up' | 'down'; performance: string; cash: string; reserved: string; totalCash: string;
  securities: string; count: number | null; positions: readonly PortfolioHolding[] | undefined; asOf?: string; performanceAsOf?: string; partial?: boolean; simulated?: boolean;
}) {
  const t = (fr: string, en: string) => lang === 'fr' ? fr : en;
  const positionsHeading = useRef<HTMLHeadingElement>(null);
  return <div className="portfolio-overview">
    <section className="portfolio-value" aria-labelledby="portfolio-value-heading">
      <p className="portfolio-value-context">{simulated ? t('Portefeuille virtuel · XOF','Virtual portfolio · XOF') : 'XOF'}</p>
      <h2 id="portfolio-value-heading">{t('Valeur totale du portefeuille','Total portfolio value')}</h2>
      <strong className="portfolio-value-amount">{total}</strong>
      <div className="portfolio-value-results">
        <div><span>{t('Gain / perte global(e)','Overall gain / loss')}</span><strong data-direction={gainDirection}>{gain}</strong></div>
        <div><span>{simulated ? t('Rendement du portefeuille','Portfolio return') : t('Variation des titres','Holdings change')}</span><strong>{performance}</strong>{performanceAsOf && <small>{performanceAsOf}</small>}</div>
      </div>
      {partial && <p role="status">{t('Valorisation totale indisponible : certaines cotations manquent.','Total valuation unavailable: some quotes are missing.')}</p>}
      {asOf && <p className="portfolio-value-context">{t('Valorisation simulée au','Simulated valuation at')} {asOf}</p>}
    </section>
    <div className="portfolio-essential">
      <section className="wallet-card portfolio-essential-card">
        <h2>{t('Espèces disponibles','Available cash')}</h2><strong>{cash}</strong>
        <details><summary>{t('Détails des espèces','Cash details')}</summary>
          <dl><div><dt>{t('Espèces réservées','Reserved cash')}</dt><dd>{reserved}</dd></div>
            <div><dt>{t('Espèces totales','Total cash')}</dt><dd>{totalCash}</dd></div></dl>
        </details>
      </section>
      <section className="wallet-card portfolio-essential-card">
        <h2>{t('Titres détenus','Holdings')}</h2><strong>{securities}</strong>
        <p>{count === null ? t('Positions indisponibles','Holdings unavailable') : t('Nombre de lignes','Number of holdings') + ' · ' + count}</p>
        <button className="portfolio-text-button" type="button" onClick={() => {positionsHeading.current?.focus(); positionsHeading.current?.scrollIntoView({block:'start'});}}>{t('Voir mes positions','View my holdings')} →</button>
      </section>
    </div>
    <section className="wallet-card portfolio-holdings" aria-labelledby="portfolio-positions-list">
      <div className="portfolio-holdings-heading"><h2 ref={positionsHeading} id="portfolio-positions-list" tabIndex={-1}>{t('Mes positions','My holdings')}</h2>
        <a className="wallet-inline-link" href={url(lang, simulated ? 'simulation' : 'market')}>{t('Découvrir le marché','Explore the market')} →</a></div>
      {positions === undefined ? <p role="status">{t('Positions indisponibles','Holdings unavailable')}</p> : positions.length === 0 ? <div className="portfolio-empty">
        <h3>{t('Aucun titre détenu','No holdings yet')}</h3><p>{t('Vos titres apparaîtront ici après vos premières opérations.','Your shares will appear here after your first trades.')}</p>
        <a className="button primary" href={url(lang, simulated ? 'simulation' : 'market')}>{simulated ? t('Découvrir le Marché simulé','Explore the simulated market') : t('Découvrir le marché','Explore the market')}</a>
      </div> : <div className="portfolio-holding-list">{positions.map(position => <details key={position.symbol} className="portfolio-holding">
        <summary>
          <span className="portfolio-holding-name"><strong>{position.name}</strong><small>{position.symbol}</small></span>
          <span><small>{t('Quantité','Quantity')}</small><strong>{position.quantity}</strong></span>
          <span><small>{t('PRU','Average cost')}</small><strong>{position.pru}</strong></span>
          <span><small>{simulated ? t('Cours simulé','Simulated price') : t('Dernier cours','Last price')}</small><strong>{position.price}</strong></span>
          <span><small>{t('Valorisation','Value')}</small><strong>{position.value}</strong></span>
          <span><small>{t('Gain / perte','Gain / loss')}</small><strong data-direction={position.direction}>{position.gain}</strong></span>
          <span className="portfolio-holding-chevron" aria-hidden="true">⌄</span>
        </summary>
        <div className="portfolio-holding-detail"><p>{t('Coût restant','Remaining cost')} · {position.cost}{position.date && <> · {t('Cours au','Quote at')} {position.date}</>}</p>
          {position.href && <a className="wallet-inline-link" href={position.href}>{t('Consulter la société','View company')} →</a>}
          {position.sellHref && <a className="wallet-inline-link" href={position.sellHref}>{t('Vendre virtuellement','Sell virtually')} →</a>}
        </div>
      </details>)}</div>}
    </section>
    <nav className="portfolio-secondary" aria-label={t('Autres informations du portefeuille','Additional portfolio information')}>
      <a href="#history">{t('Mes opérations','My orders')} →</a>
      <a href="#cash-movements">{t('Historique des apports et espèces','Funding and cash history')} →</a>
      <a href="#performance">{t('Mes performances','My performance')} →</a>
    </nav>
  </div>;
}
