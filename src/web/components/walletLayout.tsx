import { useEffect, useState } from 'react';
import type { KeyboardEvent, MouseEvent, ReactNode, Ref } from 'react';
import { copy, url } from '../../content';
import { companySearch, companyUrl } from '../companyRoute';
import { isSimulationPage } from '../accountFlow';
import type { SimulationPageKey } from '../accountFlow';
import { portfolioCategory, walletReport } from '../portfolioRoute';
import { brandImage, Button, Icon } from './shared';
import type { IconName } from './shared';
import type { LocaleProps } from './types';
import { brvmPath } from '../../admin/brvmAccess';

const securityLink = ['security', 'shield'] as const;
const simulationLink = ['simulation', 'globe'] as const;
const links = [
  ['dashboard', 'dashboard'], ['market', 'globe'], ['positions', 'layers'],
  simulationLink, ['history','history'], ['cash-movements','coins'], ['profile', 'account'], securityLink
] as const satisfies readonly (readonly [string, IconName])[];

const labels = {
  fr: {
    dashboard: 'Tableau de bord', market: 'Marché BRVM', positions: 'Mon portefeuille',
    simulation: 'Marché simulé',
    history: 'Historique des ordres', 'cash-movements': 'Relevé',
    start: 'Accueil', marketShort: 'Marché',
    positionsShort: 'Portefeuille', more: 'Plus', navigation: 'Navigation du portefeuille', account: 'Compte et langue', profile: 'Profil',
    security: 'Sécurité du compte', logout: 'Se déconnecter', returnHome: 'Retour au site SIRAX', mode: 'Simulation BRVM · XOF'
  },
  en: {
    dashboard: 'Dashboard', market: 'BRVM market', positions: 'My portfolio',
    simulation: 'Simulated market',
    history: 'Order history', 'cash-movements': 'Cash statement',
    start: 'Home', marketShort: 'Market',
    positionsShort: 'Portfolio', more: 'More', navigation: 'Portfolio navigation', account: 'Account and language', profile: 'Profile',
    security: 'Account security', logout: 'Sign out', returnHome: 'Back to the SIRAX website', mode: 'BRVM simulation · XOF'
  }
} as const;

function closeOnEscape(event: KeyboardEvent<HTMLDetailsElement>) {
  if (event.key !== 'Escape' || !event.currentTarget.open) return;
  event.currentTarget.open = false;
  event.currentTarget.querySelector('summary')?.focus();
}

export function WalletLayout({ lang, page = 'wallet', children, sessionReady, busy,
  signOut, accountMenu, accountActions, companySymbol, walletHash, canOpenBrvmAdmin, onNavigate }: LocaleProps & {
  page?: 'wallet' | 'market' | 'company' | SimulationPageKey; children: ReactNode; sessionReady: boolean; busy: boolean; companySymbol?: string; walletHash?: string;
  signOut: () => Promise<void>; accountMenu?: Ref<HTMLDetailsElement>; accountActions?: ReactNode; canOpenBrvmAdmin?: boolean;
  onNavigate?: (event: MouseEvent<HTMLDivElement>) => void;
}) {
  const m = labels[lang];
  const [companyHash, setCompanyHash] = useState('');
  useEffect(() => {
    if (page !== 'company') return;
    function readHash() { setCompanyHash(window.location.hash); }
    readHash();
    window.addEventListener('hashchange', readHash);
    return () => window.removeEventListener('hashchange', readHash);
  }, [page]);
  const hash = walletHash ?? '';
  const simulationPage = isSimulationPage(page);
  const section = simulationPage ? 'simulation' : page !== 'wallet' ? 'market' : portfolioCategory(hash) ? 'positions'
    : walletReport(hash) === 'orders' ? 'history' : walletReport(hash) === 'cash' ? 'cash-movements'
      : links.find(([key]) => key !== 'market' && hash === '#' + key)?.[0] ?? 'dashboard';
  const sectionHeading = walletReport(hash) ? 'wallet-report-heading' : section === 'positions' ? 'portfolio-positions-heading'
    : section === 'profile' ? 'wallet-profile-heading' : section === 'security' ? 'wallet-security-heading' : undefined;
  const alternate = lang === 'fr' ? 'en' : 'fr';
  const alternatePath = page === 'company' ? companyUrl(alternate, companySymbol, companyHash)
    : url(alternate, page) + (page === 'simulationCompany' ? companySearch(companySymbol).replace(/^&/, '?')
      : page === 'wallet' && section !== 'dashboard' ? hash : '');

  function navLink([key, icon]: (typeof links)[number], label: string = m[key]) {
    if (key === 'simulation' && !sessionReady) return null;
    const separatePage = key === 'market' || key === 'simulation';
    const href = separatePage ? url(lang, key) : (page !== 'wallet' ? url(lang, 'wallet') : '') + '#' + key;
    return <a key={key} href={href} aria-current={section === key ? separatePage ? 'page' : 'location' : undefined}
      onClick={event => {
        if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
          event.currentTarget.closest('details')?.removeAttribute('open');
        }
      }}><Icon name={icon} /><span>{label}</span></a>;
  }

  return <div className="wallet-shell" onClick={onNavigate}>
    <a className="skip" href={simulationPage ? '#simulation-heading' : page === 'company' ? '#company-heading' : page === 'market' ? '#market-heading' : sectionHeading ? '#' + sectionHeading : '#dashboard'}
      onClick={event => {
        if (page !== 'wallet' || !sectionHeading) return;
        event.preventDefault();
        document.getElementById(sectionHeading)?.focus();
      }}>{copy[lang].skip}</a>
    <aside className="wallet-sidebar">
      <a className="wallet-brand" href={url(lang, 'home')} aria-label={m.returnHome}>
        <img src={brandImage} alt="" width="40" height="40" /><span>SIRAX</span>
      </a>
      <nav className="wallet-desktop-nav" aria-label={m.navigation}>{links.map(link => navLink(link))}</nav>
      <a className="wallet-site-link" href={url(lang, 'home')}><Icon name="diagonal" />{m.returnHome}</a>
    </aside>
    <div className="wallet-workspace">
      <header className="wallet-topbar">
        <a className="wallet-mobile-brand" href={url(lang, 'home')} aria-label={m.returnHome}>
          <img src={brandImage} alt="" width="33" height="33" /> SIRAX
        </a>
        <span className="wallet-mode"><span aria-hidden="true" />{simulationPage ? m.simulation : page === 'wallet' ? m.mode : m.market}</span>
        <details className="wallet-tablet-nav" onKeyDown={closeOnEscape}>
          <summary><Icon name="menu" />{copy[lang].menu}</summary>
          <nav className="wallet-popover" aria-label={m.navigation}>{links.map(link => navLink(link))}</nav>
        </details>
        <details className="wallet-account" ref={accountMenu} onKeyDown={closeOnEscape}>
          <summary><Icon name="account" /><span>{m.account}</span><Icon name="chevron" /></summary>
          <div className="wallet-popover">
            <a href={alternatePath} lang={alternate} hrefLang={alternate}>{alternate === 'fr' ? 'Français' : 'English'}</a>
            {sessionReady && navLink(securityLink)}
            {sessionReady && canOpenBrvmAdmin && <a href={brvmPath(lang)}>{lang === 'fr' ? 'Administration BRVM' : 'BRVM administration'}</a>}
            {accountActions}
            {sessionReady && <Button kind="quiet" icon={false} disabled={busy} onClick={() => void signOut()}>{m.logout}</Button>}
          </div>
        </details>
      </header>
      {children}
    </div>
    <nav className="wallet-mobile-nav" aria-label={m.navigation}>
      {navLink(links[0], m.start)}{navLink(links[1], m.marketShort)}{navLink(links[2], m.positionsShort)}
      <details onKeyDown={closeOnEscape}>
        <summary><Icon name="menu" /><span>{m.more}</span></summary>
        <div className="wallet-popover">{links.slice(3).map(link => navLink(link))}
          <a href={alternatePath} lang={alternate} hrefLang={alternate}><Icon name="globe" /><span>{alternate === 'fr' ? 'Français' : 'English'}</span></a>
          {sessionReady && <Button kind="quiet" icon={false} disabled={busy} onClick={() => void signOut()}>{m.logout}</Button>}
        </div>
      </details>
    </nav>
  </div>;
}
