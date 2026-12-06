import type { ReactNode, Ref } from 'react';
import { walletNetContributions } from '../../core/wallet';
import type { WalletSnapshot } from '../../core/wallet';
import { Icon } from './shared';
import type { LocaleProps } from './types';

const messages = {
  fr: {
    orders: 'Historique des ordres', description: 'Retrouvez et consultez l’ensemble de vos ordres d’achat et de vente.',
    ordersPending: 'L’historique des ordres n’est pas encore disponible.',
    performance: 'Performance', noWallet: 'Créez votre portefeuille pour suivre vos espèces et vos apports.',
    dashboard: 'Retour au tableau de bord', unavailable: 'Indisponible', cashOnly: 'Espèces uniquement',
    metrics: ['Valeur actuelle du portefeuille', 'Total des apports nets', 'Gain / Perte globale', 'Performance (%)'],
    evolution: 'Évolution du portefeuille', chartPending: 'L’historique de performance sera disponible après l’enregistrement de vos premières valorisations.',
    results: 'Détail des résultats', components: ['Gains et pertes réalisés', 'Gains et pertes latents', 'Revenus crédités', 'Frais comptabilisés'],
    contributions: 'Contribution à la performance', categories: ['Actions cotées', 'Obligations cotées', 'Actions non cotées', 'Obligations non cotées', 'OPCVM'],
    cashMovements: 'Mouvements d’espèces', cashPending: 'Les mouvements enregistrés apparaîtront ici.'
  },
  en: {
    orders: 'Order history', description: 'Find and review all your buy and sell orders.',
    ordersPending: 'Order history is not yet available.',
    performance: 'Performance', noWallet: 'Create your portfolio to track your cash and contributions.',
    dashboard: 'Back to the dashboard', unavailable: 'Unavailable', cashOnly: 'Cash only',
    metrics: ['Current portfolio value', 'Total net contributions', 'Total gain / loss', 'Performance (%)'],
    evolution: 'Portfolio value over time', chartPending: 'Your performance history will be available after your first valuations are recorded.',
    results: 'Results breakdown', components: ['Realized gains and losses', 'Unrealized gains and losses', 'Income received', 'Fees recorded'],
    contributions: 'Contribution to performance', categories: ['Listed equities', 'Listed bonds', 'Unlisted equities', 'Unlisted bonds', 'Investment funds'],
    cashMovements: 'Cash movements', cashPending: 'Recorded cash movements will appear here.'
  }
};

type ReportProps = LocaleProps & { heading: Ref<HTMLHeadingElement>; status: ReactNode };

export function WalletOrderHistory({ lang, heading, status, ready }: ReportProps & { ready: boolean }) {
  const m = messages[lang];
  return <div className="wallet-report">
    <header className="wallet-heading"><h1 id="wallet-report-heading" ref={heading} tabIndex={-1}>{m.orders}</h1><p>{m.description}</p></header>
    {status}
    {ready && <section className="wallet-card wallet-report-notice"><Icon name="history" /><p>{m.ordersPending}</p></section>}
  </div>;
}

export function WalletPerformance({ lang, heading, status, snapshot, xof, cashMovements }: ReportProps & {
  snapshot: WalletSnapshot | undefined; xof: (amount: string) => string; cashMovements: ReactNode;
}) {
  const m = messages[lang];
  return <div className="wallet-report">
    <header className="wallet-heading"><h1 id="wallet-report-heading" ref={heading} tabIndex={-1}>{m.performance}</h1></header>
    {status}
    {snapshot === null && <div className="wallet-card wallet-report-empty"><p>{m.noWallet}</p>
      <a className="wallet-inline-link" href="#dashboard">{m.dashboard}<Icon name="arrow" /></a>
    </div>}
    {snapshot && <>
      <dl className="wallet-position-tiles portfolio-summary-tiles portfolio-equity-metrics wallet-performance-metrics">
        {[xof(snapshot.balance), xof(walletNetContributions(snapshot)), m.unavailable, m.unavailable].map((value, index) =>
          <div key={m.metrics[index]} className={index === 0 ? 'portfolio-cash-tile' : undefined}>
            <dt>{m.metrics[index]}</dt><dd>{value}{index === 0 && <small>{m.cashOnly}</small>}</dd>
          </div>)}
      </dl>
      <section className="wallet-card" aria-labelledby="wallet-value-history">
        <h2 id="wallet-value-history">{m.evolution}</h2>
        <div className="wallet-report-notice"><Icon name="chart" /><p>{m.chartPending}</p></div>
      </section>
      <div className="wallet-report-breakdown">
        {([[m.results, m.components], [m.contributions, m.categories]] as const).map(([title, items]) =>
          <section className="wallet-card" key={title}><h2>{title}</h2>
            <dl>{items.map(item => <div key={item}><dt>{item}</dt><dd>{m.unavailable}</dd></div>)}</dl>
          </section>)}
      </div>
    </>}
    <section className="wallet-card" aria-labelledby="cash-movements" hidden={snapshot === undefined}>
      <h2 id="cash-movements" tabIndex={-1}>{m.cashMovements}</h2>{cashMovements || <p>{m.cashPending}</p>}
    </section>
  </div>;
}
