import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { copy, url } from '../../content';
import type { WalletSnapshot } from '../../core/wallet';
import { asset, Button, Icon, TextLink } from './shared';
import type { IconName } from './shared';
import type { LocaleProps } from './types';

const links = [
  ['dashboard', 'dashboard'],
  ['market', 'globe'],
  ['positions', 'layers'],
  ['history', 'history'],
  ['performance', 'chart'],
  ['discover', 'book']
] as const satisfies readonly [string, IconName][];

const messages = {
  fr: {
    dashboard: 'Tableau de bord', market: 'Marché BRVM', positions: 'Mon portefeuille', history: 'Historique',
    performance: 'Performance', discover: 'Découvrir', start: 'Accueil', marketShort: 'Marché',
    positionsShort: 'Portefeuille', more: 'Plus', navigation: 'Navigation du portefeuille', account: 'Compte et langue',
    logout: 'Se déconnecter', returnHome: 'Retour au site SIRAX', mode: 'Simulation BRVM · XOF',
    subtitle: 'Suivez votre portefeuille d’apprentissage et explorez le marché BRVM.',
    marketStatus: 'Cotations indisponibles', marketTime: 'Horodatage indisponible', marketSession: 'État de séance indisponible',
    cash: 'Solde virtuel disponible', total: 'Valeur totale du portefeuille', cashOnly: 'Espèces uniquement',
    holdings: 'Titres détenus', gains: 'Gains', losses: 'Pertes', outcome: 'Réalisés — · Latents —',
    unavailable: 'Indisponible', pendingWallet: 'En attente du portefeuille', positionsPending: 'Positions boursières indisponibles',
    overview: 'Vue d’ensemble', details: 'Voir les détails', hideDetails: 'Masquer les détails',
    equities: 'Actions', securitiesTotal: 'Total titres', availableCash: 'Disponible', cashTotal: 'Total espèces',
    walletSettings: 'Paramètres du portefeuille', fundingIntro: 'L’apport augmente le solde virtuel de votre portefeuille.',
    close: 'Fermer',
    chart: 'Évolution du portefeuille', chartPending: 'Le graphique sera disponible quand un historique de valorisation pourra être établi.',
    allocation: 'Répartition', allocationPending: 'La répartition nécessite des positions et des cours validés.',
    marketLink: 'Consulter le marché', marketOverview: 'Le marché en bref', indices: 'Indices', volume: 'Volume',
    risers: 'Top hausses', fallers: 'Top baisses', marketPending: 'Les indices, le volume, les classements et le catalogue seront affichés après validation des données de marché.',
    recent: 'Dernières opérations', historyLink: 'Voir l’historique', historyPending: 'Les opérations enregistrées apparaîtront ici.',
    training: 'Formation BRVM', news: 'Actualités boursières', trainingLink: 'Comprendre la BRVM', newsLink: 'Voir les actualités SIRAX'
  },
  en: {
    dashboard: 'Dashboard', market: 'BRVM market', positions: 'My portfolio', history: 'History',
    performance: 'Performance', discover: 'Discover', start: 'Home', marketShort: 'Market',
    positionsShort: 'Portfolio', more: 'More', navigation: 'Portfolio navigation', account: 'Account and language',
    logout: 'Sign out', returnHome: 'Back to the SIRAX website', mode: 'BRVM simulation · XOF',
    subtitle: 'Track your learning portfolio and explore the BRVM market.',
    marketStatus: 'Quotes unavailable', marketTime: 'Quote timestamp unavailable', marketSession: 'Session status unavailable',
    cash: 'Available virtual cash', total: 'Total portfolio value', cashOnly: 'Cash only',
    holdings: 'Securities held', gains: 'Gains', losses: 'Losses', outcome: 'Realized — · Unrealized —',
    unavailable: 'Unavailable', pendingWallet: 'Awaiting portfolio', positionsPending: 'Equity positions unavailable',
    overview: 'Overview', details: 'View details', hideDetails: 'Hide details',
    equities: 'Equities', securitiesTotal: 'Total securities', availableCash: 'Available', cashTotal: 'Total cash',
    walletSettings: 'Portfolio settings', fundingIntro: 'Adding virtual funds increases your portfolio cash balance.',
    close: 'Close',
    chart: 'Portfolio value over time', chartPending: 'The chart will appear once a valuation history can be established.',
    allocation: 'Allocation', allocationPending: 'Allocation requires holdings and validated prices.',
    marketLink: 'Explore the market', marketOverview: 'Market overview', indices: 'Indices', volume: 'Volume',
    risers: 'Top gainers', fallers: 'Top losers', marketPending: 'Indices, volume, rankings and the listings directory will appear once market data is validated.',
    recent: 'Recent activity', historyLink: 'View history', historyPending: 'Recorded activity will appear here.',
    training: 'BRVM learning', news: 'Market news', trainingLink: 'Understanding the BRVM', newsLink: 'Read SIRAX news'
  }
} as const;

export function PortfolioDashboard({ lang, snapshot, sessionReady, xof, status, positions, funding, created, resetFunding,
  history, recent, signOut, busy }: LocaleProps & {
  snapshot: WalletSnapshot | undefined;
  sessionReady: boolean;
  xof: (value: string) => string;
  status: ReactNode;
  positions: ReactNode;
  funding: ReactNode;
  created?: string;
  resetFunding: () => void;
  history: ReactNode;
  recent: ReactNode;
  signOut: () => Promise<void>;
  busy: boolean;
}) {
  const m = messages[lang];
  const [hash, setHash] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const settings = useRef<HTMLDialogElement>(null);
  const accountMenu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function readHash() { setHash(window.location.hash); }
    readHash();
    window.addEventListener('hashchange', readHash);
    return () => window.removeEventListener('hashchange', readHash);
  }, []);

  const section = links.find(([key]) => hash === '#' + key)?.[0] ?? 'dashboard';
  const alternate = lang === 'fr' ? 'en' : 'fr';
  const cash = snapshot ? xof(snapshot.balance) : '—';
  const metrics = [
    [m.cash, cash, snapshot ? m.mode : m.pendingWallet, 'coins'],
    [m.total, cash, snapshot ? m.cashOnly : m.pendingWallet, 'layers'],
    [m.holdings, '—', m.positionsPending, 'target'],
    [m.gains, '—', m.outcome, 'chart'],
    [m.losses, '—', m.outcome, 'chart']
  ] as const;
  const overviewCash = snapshot ? new Intl.NumberFormat(lang).format(BigInt(snapshot.balance)) : '—';
  const overview = [
    [m.equities, '—'], [m.securitiesTotal, '—'], [m.availableCash, overviewCash], [m.cashTotal, overviewCash]
  ];

  function openSettings() {
    if (!settings.current) return;
    if (accountMenu.current) accountMenu.current.open = false;
    resetFunding();
    settings.current.showModal();
  }

  function navLink([key, icon]: (typeof links)[number], label: string = m[key]) {
    return <a key={key} href={'#' + key} aria-current={section === key ? 'location' : undefined}
      onClick={event => event.currentTarget.closest('details')?.removeAttribute('open')}>
      <Icon name={icon} /><span>{label}</span>
    </a>;
  }

  function closeOnEscape(event: KeyboardEvent<HTMLDetailsElement>) {
    if (event.key !== 'Escape' || !event.currentTarget.open) return;
    event.currentTarget.open = false;
    event.currentTarget.querySelector('summary')?.focus();
  }

  return <div className="wallet-shell">
    <a className="skip" href="#dashboard">{copy[lang].skip}</a>
    <aside className="wallet-sidebar">
      <a className="wallet-brand" href={url(lang, 'home')} aria-label={m.returnHome}>
        <img src={asset('LOGO.jpeg')} alt="" width="40" height="40" /><span>SIRAX</span>
      </a>
      <nav className="wallet-desktop-nav" aria-label={m.navigation}>{links.map(link => navLink(link))}</nav>
      <a className="wallet-site-link" href={url(lang, 'home')}><Icon name="diagonal" />{m.returnHome}</a>
    </aside>
    <div className="wallet-workspace">
      <header className="wallet-topbar">
        <a className="wallet-mobile-brand" href={url(lang, 'home')} aria-label={m.returnHome}>
          <img src={asset('LOGO.jpeg')} alt="" width="33" height="33" /> SIRAX
        </a>
        <span className="wallet-mode"><span aria-hidden="true" />{m.mode}</span>
        <details className="wallet-tablet-nav" onKeyDown={closeOnEscape}>
          <summary><Icon name="menu" />{copy[lang].menu}</summary>
          <nav className="wallet-popover" aria-label={m.navigation}>{links.map(link => navLink(link))}</nav>
        </details>
        <details className="wallet-account" ref={accountMenu} onKeyDown={closeOnEscape}>
          <summary><Icon name="account" /><span>{m.account}</span><Icon name="chevron" /></summary>
          <div className="wallet-popover">
            <a href={url(alternate, 'wallet') + (section === 'dashboard' ? '' : '#' + section)} lang={alternate} hrefLang={alternate}>
              {alternate === 'fr' ? 'Français' : 'English'}
            </a>
            {snapshot && <Button kind="quiet" icon={false} disabled={busy} onClick={openSettings}>{m.walletSettings}</Button>}
            {sessionReady && <Button kind="quiet" icon={false} disabled={busy} onClick={() => void signOut()}>{m.logout}</Button>}
          </div>
        </details>
      </header>
      <section className="wallet-heading" id="dashboard" tabIndex={-1}>
        <h1>{m.dashboard}</h1><p>{m.subtitle}</p>
      </section>
      <div className="wallet-ticker" role="region" aria-label={m.market} tabIndex={0}><Icon name="globe" /><strong>{m.marketStatus}</strong>
        <span>{m.marketTime}</span><span>{m.marketSession}</span>
      </div>
      <div className="wallet-metrics">
        {metrics.map(([label, value, note, icon]) => <dl className="wallet-metric" key={label}>
          <dt>{label}<Icon name={icon} /></dt><dd className="wallet-metric-value">{value}</dd><dd>{note}</dd>
        </dl>)}
      </div>
      {status}
      <div className="wallet-dashboard-grid">
        <section className="wallet-card wallet-position-card" id="positions" tabIndex={-1}>
          <div className="wallet-position-head">
            <div><h2>{m.positions}</h2><p>{m.overview} · XOF</p></div>
            {snapshot && <Button kind="outline" icon="chevron" aria-expanded={detailsOpen} aria-controls="wallet-position-details"
              onClick={() => setDetailsOpen(!detailsOpen)}>{detailsOpen ? m.hideDetails : m.details}</Button>}
          </div>
          <dl className="wallet-position-tiles">
            {overview.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
          {snapshot && <div id="wallet-position-details" hidden={!detailsOpen}>{positions}<p>{m.positionsPending}</p></div>}
          {snapshot === null && funding}
          {created && <p className="wallet-load" role="status">{created}</p>}
        </section>
        <section className="wallet-card wallet-recent">
          <h2>{m.recent}</h2>
          {recent ?? <p>{m.historyPending}</p>}
          <a className="wallet-inline-link" href="#history">{m.historyLink}<Icon name="diagonal" /></a>
        </section>
        <section className="wallet-card wallet-analytics" id="performance" tabIndex={-1}>
          <h2>{m.performance}</h2>
          <div className="wallet-chart-placeholder">
            <Icon name="chart" /><strong>{m.chart}</strong><p>{m.chartPending}</p>
          </div>
          <div className="wallet-allocation"><Icon name="layers" /><div><h3>{m.allocation}</h3><p>{m.allocationPending}</p></div></div>
        </section>
        <section className="wallet-card wallet-market-overview">
          <h2>{m.marketOverview}</h2>
          <dl>{[m.indices, m.volume, m.risers, m.fallers].map(label => <div key={label}><dt>{label}</dt><dd>{m.unavailable}</dd></div>)}</dl>
          <a className="wallet-inline-link" href="#market">{m.marketLink}<Icon name="diagonal" /></a>
        </section>
        <section className="wallet-card wallet-wide" id="history" tabIndex={-1}>
          <h2>{m.history}</h2>{history ?? <p>{m.historyPending}</p>}
        </section>
        <section className="wallet-card" id="market" tabIndex={-1}><h2>{m.market}</h2><p>{m.marketPending}</p></section>
        <section className="wallet-card wallet-discover" id="discover" tabIndex={-1}>
          <h2>{m.discover}</h2>
          <div><h3>{m.training}</h3><TextLink lang={lang} page="articleBrvm">{m.trainingLink}</TextLink></div>
          <div><h3>{m.news}</h3><TextLink lang={lang} page="news">{m.newsLink}</TextLink></div>
        </section>
      </div>
    </div>
    <nav className="wallet-mobile-nav" aria-label={m.navigation}>
      {navLink(links[0], m.start)}{navLink(links[1], m.marketShort)}{navLink(links[2], m.positionsShort)}
      <details onKeyDown={closeOnEscape}>
        <summary><Icon name="menu" /><span>{m.more}</span></summary>
        <div className="wallet-popover">{links.slice(3).map(link => navLink(link))}
          <a href={url(alternate, 'wallet') + (section === 'dashboard' ? '' : '#' + section)} lang={alternate} hrefLang={alternate}>
            <Icon name="globe" /><span>{alternate === 'fr' ? 'Français' : 'English'}</span>
          </a>
          {sessionReady && <Button kind="quiet" icon={false} disabled={busy} onClick={() => void signOut()}>{m.logout}</Button>}
        </div>
      </details>
    </nav>
    {snapshot && <dialog className="wallet-settings" ref={settings} aria-labelledby="wallet-settings-title"
      onClose={() => accountMenu.current?.querySelector('summary')?.focus()}>
      <div className="wallet-settings-head">
        <h2 id="wallet-settings-title">{m.walletSettings}</h2>
        <Button kind="quiet" icon="close" onClick={() => settings.current?.close()}>{m.close}</Button>
      </div>
      <p>{m.fundingIntro}</p>{funding}
    </dialog>}
  </div>;
}
