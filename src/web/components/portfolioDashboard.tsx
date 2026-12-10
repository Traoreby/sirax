import type { SimulationServices } from '../simulationServices';
import { SimulationOrders } from './simulation/orders-ui';
import { SimulationPortfolio } from './simulation/portfolio-ui';
import { useEffect, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { url } from '../../content';
import type { WalletSnapshot } from '../../core/wallet';
import type { AccountSecurityServices, ProfileServices } from '../../core/services';
import { portfolioCategory, walletReport } from '../portfolioRoute';
import { Button, Icon, TextLink } from './shared';
import { PortfolioPositions } from './portfolioPositions';
import { WalletLayout } from './walletLayout';
import { WalletOrderHistory, WalletPerformance } from './walletReports';
import { WalletProfile } from './walletProfile';
import { WalletAccountSecurity } from './accountSecurity';
import type { LocaleProps } from './types';

const messages = {
  fr: {
    dashboard: 'Tableau de bord', market: 'Marché BRVM', positions: 'Mon portefeuille',
    performance: 'Performance', discover: 'Découvrir', mode: 'Simulation BRVM · XOF',
    subtitle: 'Suivez votre portefeuille d’apprentissage et explorez le marché BRVM.',
    marketStatus: 'Cotations indisponibles', marketTime: 'Horodatage des cotations indisponible', marketSession: 'État de séance',
    cash: 'Solde virtuel disponible', total: 'Valeur totale du portefeuille', cashOnly: 'Valorisation partielle · espèces uniquement',
    holdings: 'Titres détenus', gains: 'Gains', losses: 'Pertes', outcome: 'Réalisés — · Latents —',
    unavailable: 'Indisponible', pendingWallet: 'En attente du portefeuille', positionsPending: 'Positions boursières indisponibles',
    overview: 'Vue d’ensemble', details: 'Voir les détails',
    welcome: 'Bienvenue ! Créez votre portefeuille virtuel pour commencer la simulation.',
    createWallet: 'Créer mon portefeuille', hideCreation: 'Masquer le formulaire',
    holdingCount: 'Nombre de lignes détenues', securitiesQuantity: 'Quantité totale de titres',
    availableCash: 'Disponible', contributions: 'Apports cumulés',
    walletSettings: 'Paramètres du portefeuille',
    fundingIntro: 'L’apport augmente le solde virtuel de votre portefeuille.',
    close: 'Fermer',
    chart: 'Évolution du portefeuille', chartPending: 'Le graphique sera disponible quand un historique de valorisation pourra être établi.',
    outcomePending: 'Le calcul des gains et pertes nécessite des opérations boursières et des cours validés.',
    allocation: 'Répartition', allocationPending: 'La répartition nécessite des positions et des cours validés.',
    marketLink: 'Consulter le marché', marketOverview: 'Le marché en bref', indices: 'Indices', volume: 'Volume',
    risers: 'Top hausses', fallers: 'Top baisses', marketPending: 'Les indices, le volume, les classements et le catalogue seront affichés après validation des données de marché.',
    recent: 'Dernières opérations', operationTimes: 'Horaires des opérations en UTC.',
    cashLink: 'Voir les mouvements d’espèces', performanceLink: 'Voir la performance', historyPending: 'Les opérations enregistrées apparaîtront ici.',
    training: 'Formation BRVM', news: 'Actualités boursières', trainingLink: 'Comprendre la BRVM', newsLink: 'Voir les actualités SIRAX'
  },
  en: {
    dashboard: 'Dashboard', market: 'BRVM market', positions: 'My portfolio',
    performance: 'Performance', discover: 'Discover', mode: 'BRVM simulation · XOF',
    subtitle: 'Track your learning portfolio and explore the BRVM market.',
    marketStatus: 'Quotes unavailable', marketTime: 'Market quote timestamp unavailable', marketSession: 'Trading session status',
    cash: 'Available virtual cash', total: 'Total portfolio value', cashOnly: 'Partial valuation · cash only',
    holdings: 'Securities held', gains: 'Gains', losses: 'Losses', outcome: 'Realized — · Unrealized —',
    unavailable: 'Unavailable', pendingWallet: 'Awaiting portfolio', positionsPending: 'Equity positions unavailable',
    overview: 'Overview', details: 'View details',
    welcome: 'Welcome! Create your virtual portfolio to start the simulation.',
    createWallet: 'Create my portfolio', hideCreation: 'Hide the form',
    holdingCount: 'Number of holdings', securitiesQuantity: 'Total shares held',
    availableCash: 'Available cash', contributions: 'Total added',
    walletSettings: 'Portfolio settings',
    fundingIntro: 'Adding virtual funds increases your portfolio cash balance.',
    close: 'Close',
    chart: 'Portfolio value over time', chartPending: 'The chart will appear once a valuation history can be established.',
    outcomePending: 'Calculating gains and losses requires equity trades and validated prices.',
    allocation: 'Allocation', allocationPending: 'Allocation requires holdings and validated prices.',
    marketLink: 'Explore the market', marketOverview: 'Market overview', indices: 'Indices', volume: 'Volume',
    risers: 'Top gainers', fallers: 'Top losers', marketPending: 'Indices, volume, rankings and the listings directory will appear once market data is validated.',
    recent: 'Recent activity', operationTimes: 'Transaction times are shown in UTC.',
    cashLink: 'View cash movements', performanceLink: 'View performance', historyPending: 'Recorded activity will appear here.',
    training: 'BRVM learning', news: 'Market news', trainingLink: 'Understanding the BRVM', newsLink: 'Read SIRAX news'
  }
} as const;

export function PortfolioDashboard({ lang, snapshot, sessionReady, loading, xof, status, funding, created, resetFunding,
  cashMovements, recent, signOut, busy, profile, security, canOpenBrvmAdmin, simulation }: LocaleProps & {
  snapshot: WalletSnapshot | undefined;
  sessionReady: boolean;
  loading: boolean;
  xof: (value: string) => string;
  status: ReactNode;
  funding: ReactNode;
  created?: string;
  resetFunding: () => void;
  cashMovements: ReactNode;
  recent: ReactNode;
  signOut: () => Promise<void>;
  busy: boolean;
  profile?: ProfileServices;
  security?: AccountSecurityServices;
  canOpenBrvmAdmin?: boolean;
  simulation?: SimulationServices;
}) {
  const m = messages[lang];
  const [scope, setScope] = useState<string>();
  useEffect(() => {
    let current = true;
    setScope(undefined);
    void simulation?.scope().then(value => { if (current) setScope(value); }).catch(() => {});
    return () => { current = false; };
  }, [simulation]);
  const [hash, setHash] = useState('');
  const category = portfolioCategory(hash);
  const showingPositions = hash === '#positions' || category !== undefined;
  const report = walletReport(hash);
  const showingProfile = hash === '#profile';
  const showingSecurity = hash === '#security';
  const showingSubview = showingPositions || report !== undefined || showingProfile || showingSecurity;
  const showCashMovements = hash === '#cash-movements' && snapshot !== undefined;
  const portfolioHeading = useRef<HTMLHeadingElement>(null);
  const dashboardHeading = useRef<HTMLElement>(null);
  const previousSubview = useRef(false);
  useEffect(() => {
    function readHash() { setHash(window.location.hash); }
    readHash();
    window.addEventListener('hashchange', readHash);
    return () => window.removeEventListener('hashchange', readHash);
  }, []);
  useEffect(() => {
    if (showingSubview) {
      const cashHeading = showCashMovements ? document.getElementById('cash-movements') : null;
      (cashHeading ?? portfolioHeading.current)?.focus({ preventScroll: true });
      if (cashHeading) cashHeading.scrollIntoView();
      else window.scrollTo(0, 0);
    } else if (previousSubview.current) {
      const destination = document.getElementById(hash.slice(1)) ?? dashboardHeading.current;
      destination?.focus({ preventScroll: true });
      destination?.scrollIntoView();
    }
    previousSubview.current = showingSubview;
  }, [hash, showingSubview, showCashMovements]);
  const settings = useRef<HTMLDialogElement>(null);
  const accountMenu = useRef<HTMLDetailsElement>(null);
  const settingsTrigger = useRef<HTMLElement | null>(null);
  const cash = snapshot ? xof(snapshot.balance) : '—';
  const metrics = [
    [m.cash, cash, snapshot ? m.mode : m.pendingWallet, 'coins'],
    [m.total, cash, snapshot ? m.cashOnly : m.pendingWallet, 'layers'],
    [m.holdings, '—', m.positionsPending, 'target'],
    [m.gains, '—', m.outcome, 'chart'],
    [m.losses, '—', m.outcome, 'chart']
  ] as const;
  const overviewAmount = new Intl.NumberFormat(lang);
  const overviewCash = snapshot ? overviewAmount.format(BigInt(snapshot.balance)) : '—';
  const overviewContributions = snapshot ? overviewAmount.format(BigInt(snapshot.deposits)) : '—';
  const overview = [
    [m.holdingCount, '—'], [m.securitiesQuantity, '—'], [m.availableCash, overviewCash], [m.contributions, overviewContributions]
  ];

  function openSettings(event: MouseEvent<HTMLButtonElement>) {
    if (!settings.current || settings.current.open) return;
    const menu = accountMenu.current;
    settingsTrigger.current = menu?.contains(event.currentTarget) ? menu.querySelector('summary') : event.currentTarget;
    if (menu) menu.open = false;
    resetFunding();
    settings.current.showModal();
  }

  return <WalletLayout lang={lang} sessionReady={sessionReady} busy={busy} signOut={signOut} accountMenu={accountMenu} walletHash={hash}
    canOpenBrvmAdmin={canOpenBrvmAdmin}
    accountActions={snapshot && <Button kind="quiet" icon={false} disabled={busy} onClick={openSettings}>{m.walletSettings}</Button>}>
    {showingProfile ? <WalletProfile lang={lang} service={profile} heading={portfolioHeading} />
      : showingSecurity ? <WalletAccountSecurity key={sessionReady ? 'authenticated' : 'anonymous'}
        lang={lang} service={security} heading={portfolioHeading} />
      : simulation && scope && snapshot && (showingPositions && category === 'listed-equities' || report) ?
        <><h1 id={showingPositions ? 'portfolio-positions-heading' : 'wallet-report-heading'} ref={portfolioHeading} tabIndex={-1}>
          {showingPositions ? m.positions : report === 'history' ? (lang === 'fr' ? 'Historique des ordres' : 'Order history') : 'Performance'}</h1>
          {showingPositions && <a className="wallet-inline-link" href="#positions">{lang === 'fr' ? 'Retour à Mon portefeuille' : 'Back to My portfolio'}</a>}
          {showingPositions && <Button kind="quiet" icon={false} onClick={openSettings}>{m.walletSettings}</Button>}
          {report === 'history' ? <SimulationOrders key={scope} lang={lang} scope={scope} symbol="" open={false} transport={simulation.request} />
            : <SimulationPortfolio key={scope} lang={lang} scope={scope} transport={simulation.request} view={showingPositions ? 'positions' : showCashMovements ? 'cash' : 'performance'} />}</>
      : showingPositions ? <PortfolioPositions lang={lang} category={category} snapshot={snapshot} status={status}
      heading={portfolioHeading} busy={busy} openSettings={openSettings} simulation={simulation && scope ? {service:simulation,scope} : undefined} />
      : report === 'history' ? <WalletOrderHistory lang={lang} heading={portfolioHeading} status={status} ready={snapshot !== undefined} />
      : report === 'performance' ? <WalletPerformance lang={lang} heading={portfolioHeading} status={status} snapshot={snapshot}
        xof={xof} cashMovements={cashMovements} /> : <>
      <section ref={dashboardHeading} className="wallet-heading" id="dashboard" tabIndex={-1}>
        <h1>{m.dashboard}</h1><p>{m.subtitle}</p>
      </section>
      <div className="wallet-ticker" role="region" aria-label={m.market} tabIndex={0}><Icon name="globe" /><strong>{m.marketStatus}</strong>
        <span>{m.marketTime}</span>
      </div>
      {simulation && scope && snapshot ? <SimulationPortfolio key={scope} lang={lang} scope={scope} transport={simulation.request} view="overview" />
        : <div className="wallet-metrics" aria-busy={loading}>
        {metrics.map(([label, value, note, icon], index) => <dl className="wallet-metric" key={label}>
          <dt>{label}<Icon name={icon} /></dt>
          <dd className="wallet-metric-value">{loading && index < 2
            ? <span className="wallet-loading-line" aria-hidden="true" /> : value}</dd><dd>{note}</dd>
        </dl>)}
      </div>
      }
      {status}
      <div className="wallet-dashboard-grid">
        <section className="wallet-card wallet-position-card" id="positions" tabIndex={-1}>
          <div className="wallet-position-head">
            <div><h2>{m.positions}</h2><p>{m.overview} · XOF</p></div>
            {snapshot && <a href="#positions" className="button primary">{m.details}<Icon name="chevron" /></a>}
          </div>
          {snapshot === null && <div className="wallet-onboarding">
            <p>{m.welcome}</p>
            <details onToggle={event => {
              if (event.currentTarget.open) event.currentTarget.querySelector('input')?.focus();
            }}>
              <summary className="button primary">
                <span className="wallet-create-label">{m.createWallet}</span>
                <span className="wallet-creation-close-label">{m.hideCreation}</span>
                <Icon name="chevron" />
              </summary>
              {funding}
            </details>
          </div>}
          {!(simulation && scope && snapshot) && <dl className="wallet-position-tiles">
            {overview.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>}
          {created && <p className="wallet-load" role="status">{created}</p>}
        </section>
        <section className="wallet-card wallet-recent" aria-busy={loading}>
          <h2>{m.recent}</h2>
          {recent && <p>{m.operationTimes}</p>}
          {loading ? <div className="wallet-loading-operations" aria-hidden="true">
            <span className="wallet-loading-line" /><span className="wallet-loading-line" />
          </div> : recent ?? <p>{m.historyPending}</p>}
          {snapshot && <a className="wallet-inline-link" href="#cash-movements">{m.cashLink}<Icon name="diagonal" /></a>}
        </section>
        <section className="wallet-card wallet-analytics">
          <h2>{m.performance}</h2>
          <div className="wallet-chart-placeholder">
            <Icon name="chart" /><strong>{m.chart}</strong><p>{m.chartPending}</p><p>{m.outcomePending}</p>
          </div>
          <div className="wallet-allocation"><Icon name="layers" /><div><h3>{m.allocation}</h3><p>{m.allocationPending}</p></div></div>
          <a className="wallet-inline-link" href="#performance">{m.performanceLink}<Icon name="diagonal" /></a>
        </section>
        <section className="wallet-card wallet-market-overview">
          <h2>{m.marketOverview}</h2>
          <dl>{[m.marketSession, m.indices, m.volume, m.risers, m.fallers].map(label => <div key={label}><dt>{label}</dt><dd>{m.unavailable}</dd></div>)}</dl>
          <a className="wallet-inline-link" href={url(lang, 'market')}>{m.marketLink}<Icon name="diagonal" /></a>
        </section>
        <section className="wallet-card" id="market" tabIndex={-1}><h2>{m.market}</h2><p>{m.marketPending}</p></section>
        <section className="wallet-card wallet-discover" id="discover" tabIndex={-1}>
          <h2>{m.discover}</h2>
          <div><h3>{m.training}</h3><TextLink lang={lang} page="articleBrvm">{m.trainingLink}</TextLink></div>
          <div><h3>{m.news}</h3><TextLink lang={lang} page="news">{m.newsLink}</TextLink></div>
        </section>
      </div>
    </>}
    {snapshot && <dialog className="wallet-settings" ref={settings} aria-labelledby="wallet-settings-title"
      onClose={() => {
        settingsTrigger.current?.focus();
        settingsTrigger.current = null;
      }}>
      <div className="wallet-settings-head">
        <h2 id="wallet-settings-title">{m.walletSettings}</h2>
        <Button kind="quiet" icon="close" onClick={() => settings.current?.close()}>{m.close}</Button>
      </div>
      <p>{m.fundingIntro}</p>{funding}
    </dialog>}
  </WalletLayout>;
}
