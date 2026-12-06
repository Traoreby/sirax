import { useEffect, useState } from 'react';
import { copy, url } from '../../content';
import { companyProfile } from '../../config/marketCompanies';
import type { CompanyProfile } from '../../config/marketCompanies';
import { sonatelContent } from '../../config/sonatelContent';
import type { AccountServices } from '../../core/services';
import type { WalletServices } from '../../core/wallet';
import { companyLoginPath, rememberSonatelAnchor, sonatelAnchor, sonatelSectionIds } from '../companyRoute';
import { Button, ButtonLink, Icon } from './shared';
import { Notice } from './fields';
import { WalletLayout } from './walletLayout';
import type { LocaleProps } from './types';

const messages = {
  fr: {
    back: 'Retour au Marché BRVM', portfolio: 'Mon portefeuille', other: 'Autres sociétés', navigation: 'Sections de la fiche',
    presentation: 'Présentation de la société', quotes: 'Informations boursières', finances: 'Informations financières',
    history: 'Historique et évolution du titre', documents: 'Documents officiels',
    lastClose: 'Dernier cours', dailyChange: 'Variation journalière', lastQuote: 'Dernière cotation', unavailable: 'Indisponible',
    issuer: 'Société', ticker: 'Symbole', exchange: 'Marché', currency: 'Devise', session: 'État de la séance',
    quoteTimestamp: 'Date et heure de référence', dailyChangeUnit: 'Montant en XOF et pourcentage',
    quoteDetails: 'Détail des cotations', value: 'Valeur',
    quoteDescriptions: ['Dernier cours de clôture', 'Clôture de la séance précédente', 'Prix à l’ouverture', 'Prix maximum de la séance', 'Prix minimum de la séance', 'Écart avec la clôture précédente, en XOF et en %', 'Nombre d’actions échangées', 'Montant des transactions en XOF', 'Date et heure du cours de référence'],
    previousClose: 'Cours précédent', opening: 'Ouverture', high: 'Plus haut', low: 'Plus bas', volume: 'Volume échangé', tradedValue: 'Valeur échangée',
    periods: ['1 mois', '3 mois', '6 mois', '1 an', '3 ans', 'Historique complet'], plannedPeriods: 'Périodes prévues',
    splitHistory: 'Les cours antérieurs et postérieurs au fractionnement d’octobre 2026 devront être comparés sur une base ajustée.',
    performance: 'Statistiques et performances', performanceFields: ['Performance sur 1 mois', 'Performance sur 3 mois', 'Performance sur 6 mois', 'Performance sur 1 an', 'Plus haut sur 52 semaines', 'Plus bas sur 52 semaines', 'Volume moyen échangé'],
    performanceUnavailable: 'Ces indicateurs nécessitent un historique de cotations suffisamment complet.',
    events: 'Événements boursiers', dividendEvent: 'Mise en paiement du dividende 2025', dividendDetail: 'Voir le détail dans Informations financières',
    simulations: 'Simulations d’achat et de vente', simulationsUnavailable: 'Les simulations nécessitent des cours fiables. Elles seront virtuelles et ne transmettront aucun ordre réel à la BRVM.',
    overview: 'Présentation générale', founded: 'Création', origin: 'Pays d’origine', sector: 'Secteur',
    businessHistory: 'Historique et développement', presence: 'Implantation et filiales', services: 'Activités et services', businessSource: 'Orange Business Sénégal',
    quotesUnavailable: 'Cotations indisponibles', quoteStatus: 'En attente d’une source de cotations autorisée.',
    historyUnavailable: 'Le graphique des cours sera disponible après intégration d’un historique autorisé.', reports: 'Consulter les rapports sur le site de la BRVM',
    reportsInfo: 'La BRVM publie les états financiers, les rapports d’activité et les communiqués de Sonatel.',
    split: 'Fractionnement', splitRatio: 'actions nouvelles pour une ancienne', splitSource: 'Avis de fractionnement · BRVM',
    annual: 'Résultats annuels consolidés', interim: 'Résultats consolidés sur neuf mois', unit: 'milliards de FCFA',
    metric: 'Indicateur', revenue: 'Chiffre d’affaires', netIncome: 'Résultat net', operatingIncome: 'Résultat d’exploitation',
    ebitdaal: 'EBITDA après loyers (EBITDAAL)', capex: 'Investissements (CAPEX)',
    asOf: 'Période close le', published: 'Publié le', statements: 'États financiers IFRS · BRVM', release: 'Communiqué du Groupe Sonatel',
    interimSource: 'Rapport d’activité · BRVM', change: 'Évolution',
    changeNote: 'Le chiffre d’affaires et le résultat net reprennent les variations publiées par Sonatel. Les autres variations sont calculées sur les montants affichés.',
    dividend: 'Dividende net par action', fiscalYear: 'Exercice', perShare: 'FCFA par action', payment: 'Mis en paiement le',
    dividendSource: 'Avis de dividende · BRVM', preSplit: 'Montant net pour une action ancienne. Fractionnement le',
    profileSource: 'Fiche de l’émetteur · BRVM', officialWebsite: 'Présentation du groupe', corporateHistory: 'Historique de l’entreprise',
    listing: 'Introduction à la BRVM',
    loading: 'Vérification de la session…', retry: 'Réessayer',
    missing: 'Cette société ne dispose pas encore d’une fiche vérifiée sur SIRAX.'
  },
  en: {
    back: 'Back to the BRVM market', portfolio: 'My portfolio', other: 'Other companies', navigation: 'Company profile sections',
    presentation: 'Company overview', quotes: 'Market information', finances: 'Financial information',
    history: 'Share history and price performance', documents: 'Official documents',
    lastClose: 'Last close', dailyChange: 'Daily change', lastQuote: 'Last quote', unavailable: 'Unavailable',
    issuer: 'Company', ticker: 'Ticker', exchange: 'Exchange', currency: 'Currency', session: 'Session status',
    quoteTimestamp: 'Quote date and time', dailyChangeUnit: 'Amount in XOF and percentage',
    quoteDetails: 'Detailed quotes', value: 'Value',
    quoteDescriptions: ['Most recent closing price', 'Previous session’s closing price', 'Price at the open', 'Highest price in the session', 'Lowest price in the session', 'Change from the previous close, in XOF and %', 'Number of shares traded', 'Total value traded in XOF', 'Date and time of the reference price'],
    previousClose: 'Previous close', opening: 'Open', high: 'Session high', low: 'Session low', volume: 'Traded volume', tradedValue: 'Traded value',
    periods: ['1 month', '3 months', '6 months', '1 year', '3 years', 'Full history'], plannedPeriods: 'Planned periods',
    splitHistory: 'Prices before and after the October 2026 share split will need to be compared on an adjusted basis.',
    performance: 'Statistics and performance', performanceFields: ['1-month return', '3-month return', '6-month return', '1-year return', '52-week high', '52-week low', 'Average trading volume'],
    performanceUnavailable: 'These measures require a sufficiently complete price history.',
    events: 'Market events', dividendEvent: 'Payment of the 2025 dividend', dividendDetail: 'See details in Financial information',
    simulations: 'Buy and sell simulations', simulationsUnavailable: 'Simulations require reliable prices. They will be virtual and will submit no real orders to the BRVM.',
    overview: 'At a glance', founded: 'Founded', origin: 'Country of origin', sector: 'Sector',
    businessHistory: 'History and development', presence: 'Markets and subsidiaries', services: 'Activities and services', businessSource: 'Orange Business Senegal',
    quotesUnavailable: 'Quotes unavailable', quoteStatus: 'Awaiting an authorised source of market quotes.',
    historyUnavailable: 'A price chart will be available once an authorised price history is integrated.', reports: 'View reports on the BRVM website',
    reportsInfo: 'The BRVM publishes Sonatel’s financial statements, activity reports and announcements.',
    split: 'Share split', splitRatio: 'new shares for each old share', splitSource: 'Share split notice · BRVM',
    annual: 'Consolidated annual results', interim: 'Consolidated nine-month results', unit: 'billion XOF',
    metric: 'Metric', revenue: 'Revenue', netIncome: 'Net income', operatingIncome: 'Operating income',
    ebitdaal: 'EBITDA after leases (EBITDAAL)', capex: 'Capital expenditure (CAPEX)',
    asOf: 'Period ended', published: 'Published on', statements: 'IFRS financial statements · BRVM', release: 'Sonatel Group release',
    interimSource: 'Activity report · BRVM', change: 'Change',
    changeNote: 'Revenue and net income changes are as reported by Sonatel. The other changes are calculated from the displayed amounts.',
    dividend: 'Net dividend per share', fiscalYear: 'Fiscal year', perShare: 'XOF per share', payment: 'Payment date',
    dividendSource: 'Dividend notice · BRVM', preSplit: 'Net amount for one pre-split share. Share split on',
    profileSource: 'BRVM issuer profile', officialWebsite: 'Company overview', corporateHistory: 'Company history',
    listing: 'BRVM listing date',
    loading: 'Checking your session…', retry: 'Try again',
    missing: 'This company does not have a verified profile on SIRAX yet.'
  }
} as const;

const sonatelSectionLabels = {
  'company-overview': 'presentation', 'company-quotes': 'quotes',
  'company-financials': 'finances', 'company-documents': 'documents'
} as const;

type CompanyState = { status: 'loading' | 'error' } | { status: 'ready'; profile?: CompanyProfile };

export function CompanyPage({ lang, account, wallet }: LocaleProps & { account?: AccountServices; wallet?: WalletServices }) {
  const m = messages[lang];
  const [state, setState] = useState<CompanyState>({ status: 'loading' });
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const profile = state.status === 'ready' && state.profile?.symbol === 'SNTS' ? state.profile : undefined;
  const marketPath = url(lang, 'market');

  useEffect(() => {
    if (!account) return;
    const requested = companyProfile(new URLSearchParams(window.location.search).get('symbol'));
    let active = true;
    const unsubscribe = wallet?.onAccountChanged(() => {
      active = false;
      setState({ status: 'loading' });
      setRevision(value => value + 1);
    });
    account.signedIn().then(signedIn => {
      if (!active) return;
      if (signedIn) setState({ status: 'ready', profile: requested });
      else {
        rememberSonatelAnchor(requested?.symbol === 'SNTS' ? window.location.hash : '');
        window.location.replace(companyLoginPath(lang, requested?.symbol));
      }
    }).catch(() => { if (active) setState({ status: 'error' }); });
    return () => { active = false; unsubscribe?.(); };
  }, [account, wallet, lang, revision]);

  async function signOut() {
    if (!account || busy) return;
    setBusy(true);
    setLogoutError(false);
    try {
      await account.signOut();
      window.location.replace(companyLoginPath(lang, profile?.symbol));
    } catch {
      setBusy(false);
      setLogoutError(true);
    }
  }

  return <WalletLayout lang={lang} page="company" companySymbol={profile?.symbol}
    sessionReady={state.status === 'ready'} busy={busy} signOut={signOut}>
    <div className="company-page">
      <div className="company-back"><a className="market-company-link" href={marketPath}>{m.back}</a></div>
      <section className="wallet-heading company-heading" id="company-heading" tabIndex={-1}>
        {profile && <span className="company-symbol" aria-hidden="true">{profile.symbol}</span>}
        <div>
          <h1>{profile?.name ?? copy[lang].company}</h1>
          {profile && <>
            <p>{profile.legalName}</p>
            <p className="company-identity">{profile.symbol} · {profile.sector[lang]} · {profile.country[lang]}</p>
          </>}
        </div>
        <ButtonLink lang={lang} page="wallet" kind="outline" icon="diagonal">{m.portfolio}</ButtonLink>
      </section>
      {logoutError && <Notice tone="error">{copy[lang].serviceError}</Notice>}
      {state.status === 'loading' && <p role="status">{m.loading}</p>}
      {state.status === 'error' && <Notice tone="error">{copy[lang].serviceError}{' '}
        <Button kind="quiet" icon={false} onClick={() => {
          setState({ status: 'loading' });
          setRevision(value => value + 1);
        }}>{m.retry}</Button>
      </Notice>}
      {state.status === 'ready' && !profile && <Notice tone="warning">{m.missing}</Notice>}
      {profile && <SonatelSections lang={lang} profile={profile} marketPath={marketPath} />}
    </div>
  </WalletLayout>;
}

function SonatelSections({ lang, profile, marketPath }: LocaleProps & { profile: CompanyProfile; marketPath: string }) {
  const m = messages[lang];
  const [anchor, setAnchor] = useState('');

  useEffect(() => {
    function followAnchor() {
      const fragment = sonatelAnchor(window.location.hash);
      setAnchor(fragment);
      if (!fragment) return;
      const heading = document.getElementById(fragment.slice(1));
      heading?.focus({ preventScroll: true });
    }
    followAnchor();
    // A direct link can arrive before the authenticated content is mounted.
    const fragment = sonatelAnchor(window.location.hash);
    if (fragment) document.getElementById(fragment.slice(1))?.scrollIntoView({ behavior: 'instant' });
    window.addEventListener('hashchange', followAnchor);
    return () => window.removeEventListener('hashchange', followAnchor);
  }, []);

  const activeSection = anchor === '#company-history' ? '#company-quotes' : anchor;
  return <>
    <nav className="company-shortcuts" aria-label={m.navigation}>
      {sonatelSectionIds.map(id => <a key={id} href={'#' + id}
        aria-current={activeSection === '#' + id ? 'location' : undefined}>{m[sonatelSectionLabels[id]]}</a>)}
    </nav>
    <p className="wallet-ticker company-quote-status"><Icon name="globe" /><strong>{m.quotesUnavailable}</strong></p>
    <div className="company-grid sonatel-grid">
      <section className="wallet-card company-card sonatel-overview" aria-labelledby="company-overview">
        <h2 id="company-overview" tabIndex={-1}>{m.presentation}</h2>
        <h3>{m.overview}</h3>
        <p><strong>{profile.legalName}</strong></p>
        <dl className="sonatel-company-facts">
          <div><dt>{m.founded}</dt><dd>{profile.foundedYear}</dd></div>
          <div><dt>{m.origin}</dt><dd>{profile.country[lang]}</dd></div>
          <div><dt>{m.sector}</dt><dd>{profile.sector[lang]}</dd></div>
        </dl>
        <p>{profile.overview[lang]}</p>
        <h3>{m.businessHistory}</h3><p>{sonatelContent.history[lang]}</p>
        <h3>{m.presence}</h3><p>{sonatelContent.presence[lang]}</p>
        <h3>{m.services}</h3><p>{sonatelContent.services[lang]}</p>
        <div className="company-sources">
          <a className="market-company-link" href={profile.sources.overview}>{m.officialWebsite}</a>
          <a className="market-company-link" href={profile.sources.history}>{m.corporateHistory}</a>
          <a className="market-company-link" href={sonatelContent.businessSource}>{m.businessSource}</a>
        </div>
      </section>
      <section className="wallet-card company-card sonatel-market-summary" aria-labelledby="company-quotes">
        <h2 id="company-quotes" tabIndex={-1}>{m.quotes}</h2>
        <dl className="sonatel-market-identity">
          <div><dt>{m.issuer}</dt><dd>{profile.name}</dd></div>
          <div><dt>{m.ticker}</dt><dd>{profile.symbol}</dd></div>
          <div><dt>{m.exchange}</dt><dd>BRVM</dd></div>
          <div><dt>{m.currency}</dt><dd>XOF</dd></div>
          <div><dt>{m.listing}</dt><dd><ReferenceDate lang={lang} date={profile.listingDate} /></dd></div>
        </dl>
        <p className="sonatel-market-note">{m.quoteStatus}</p>
        <dl className="sonatel-market-headlines">
          <div><dt>{m.lastClose}</dt><dd>{m.unavailable}</dd></div>
          <div><dt>{m.dailyChange}</dt><dd>{m.unavailable}</dd><dd className="sonatel-market-unit">{m.dailyChangeUnit}</dd></div>
        </dl>
        <dl className="company-quote-list sonatel-market-reference">
          <div><dt>{m.quoteTimestamp}</dt><dd>{m.unavailable}</dd></div>
          <div><dt>{m.session}</dt><dd>{m.unavailable}</dd></div>
        </dl>
        <a className="market-company-link" href={profile.sources.listing}>{m.profileSource}</a>
        <div className="sonatel-market-simulations">
          <h3>{m.simulations}</h3>
          <p>{m.simulationsUnavailable}</p>
        </div>
      </section>
      <SonatelMarketDetails lang={lang} />
      <section className="wallet-card company-card" aria-labelledby="company-financials">
        <h2 id="company-financials" tabIndex={-1}>{m.finances}</h2>
        <SonatelFinancials lang={lang} />
      </section>
      <section className="wallet-card company-card" aria-labelledby="company-documents">
        <h2 id="company-documents" tabIndex={-1}>{m.documents}</h2>
        <p>{m.reportsInfo}</p>
        <a className="market-company-link" href={profile.sources.reports}>{m.reports}</a>
      </section>
    </div>
    <div className="wallet-card company-footer">
      <a className="market-company-link" href={marketPath + '#market-catalogue-title'}>{m.other}</a>
    </div>
  </>;
}

function ReferenceDate({ lang, date }: LocaleProps & { date: string }) {
  const formatter = new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' });
  return <time dateTime={date}>{formatter.format(new Date(date + 'T00:00:00Z'))}</time>;
}

function SonatelMarketDetails({ lang }: LocaleProps) {
  const m = messages[lang];
  const { split, dividend } = sonatelContent;
  const indicators = [m.lastClose, m.previousClose, m.opening, m.high, m.low, m.dailyChange, m.volume, m.tradedValue, m.lastQuote];

  return <div className="wallet-card company-card sonatel-market-details" role="group" aria-labelledby="company-quotes">
    <h3 id="sonatel-quote-table">{m.quoteDetails}</h3>
    <table className="sonatel-quote-table" aria-labelledby="sonatel-quote-table">
      <thead><tr><th scope="col">{m.metric}</th><th scope="col">{m.value}</th></tr></thead>
      <tbody>{indicators.map((label, index) => <tr key={label}>
        <th scope="row">{label}<span>{m.quoteDescriptions[index]}</span></th>
        <td>{m.unavailable}</td>
      </tr>)}</tbody>
    </table>
    <div className="sonatel-market-block">
      <h3 id="company-history" tabIndex={-1}>{m.history}</h3>
      <p>{m.historyUnavailable}</p>
      <p><strong>{m.plannedPeriods}</strong> · {m.periods.join(' · ')}</p>
      <p>{m.splitHistory}</p>
    </div>
    <div className="sonatel-market-block">
      <h3>{m.performance}</h3>
      <p>{m.performanceUnavailable}</p>
      <dl className="sonatel-market-performance">
        {m.performanceFields.map(label => <div key={label}><dt>{label}</dt><dd>{m.unavailable}</dd></div>)}
      </dl>
    </div>
    <div className="sonatel-market-block sonatel-market-events">
      <h3>{m.events}</h3>
      <ul>
        <li>
          <p><strong>{m.split}</strong> · <ReferenceDate lang={lang} date={split.date} /></p>
          <p>{split.ratio} {m.splitRatio}.</p>
          <a className="market-company-link" href={split.source}>{m.splitSource}</a>
        </li>
        <li>
          <p><strong>{m.dividendEvent}</strong> · <ReferenceDate lang={lang} date={dividend.paymentDate} /></p>
          <div className="company-sources">
            <a className="market-company-link" href={dividend.source}>{m.dividendSource}</a>
            <a className="market-company-link" href="#company-financials">{m.dividendDetail}</a>
          </div>
        </li>
      </ul>
    </div>
  </div>;
}

function SonatelFinancials({ lang }: LocaleProps) {
  const m = messages[lang];
  const { annual, interim, dividend, split } = sonatelContent;
  const [previous, current] = annual.periods;
  const annualMetrics = ['revenue', 'netIncome', 'operatingIncome', 'ebitdaal', 'capex'] as const;
  const interimMetrics = ['revenue', 'netIncome', 'ebitdaal'] as const;
  const amount = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const percent = new Intl.NumberFormat(lang, { style: 'percent', signDisplay: 'exceptZero', minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const publishedChanges = { revenue: annual.revenueChange / 100, netIncome: annual.netIncomeChange / 100 };

  return <div className="sonatel-financials">
    <h3 id="sonatel-annual">{m.annual}</h3>
    <p>{m.unit} · {m.published} <ReferenceDate lang={lang} date={annual.publishedAt} /></p>
    <table className="sonatel-annual-table" aria-labelledby="sonatel-annual" aria-describedby="sonatel-change-note">
      <thead><tr><th scope="col">{m.metric}</th><th scope="col">{previous.year}</th><th scope="col">{current.year}</th><th scope="col">{m.change}</th></tr></thead>
      <tbody>{annualMetrics.map(metric => {
        const change = metric === 'revenue' || metric === 'netIncome' ? publishedChanges[metric]
          : (current[metric] - previous[metric]) / previous[metric];
        return <tr key={metric}>
          <th scope="row">{m[metric]}</th>
          <td>{amount.format(previous[metric])}</td>
          <td>{amount.format(current[metric])}</td>
          <td className="sonatel-annual-change">{percent.format(change)}</td>
        </tr>;
      })}</tbody>
    </table>
    <p className="sonatel-change-note" id="sonatel-change-note">{m.changeNote}</p>
    <div className="company-sources">
      <a className="market-company-link" href={annual.statements}>{m.statements}</a>
      <a className="market-company-link" href={annual.release}>{m.release}</a>
    </div>
    <h3>{m.interim}</h3>
    <p>{m.asOf} <ReferenceDate lang={lang} date={interim.periodEnd} /> · {m.published} <ReferenceDate lang={lang} date={interim.publishedAt} /></p>
    <dl className="company-quote-list sonatel-interim">
      {interimMetrics.map(metric => <div key={metric}><dt>{m[metric]}</dt><dd>{amount.format(interim[metric])} {m.unit}</dd></div>)}
    </dl>
    <a className="market-company-link" href={interim.source}>{m.interimSource}</a>
    <div className="sonatel-dividend">
      <h3>{m.dividend}</h3>
      <p className="sonatel-dividend-amount"><strong>{amount.format(dividend.netPerShare)}</strong> {m.perShare}</p>
      <p><strong>{m.fiscalYear} {dividend.year}</strong> · {m.payment} <ReferenceDate lang={lang} date={dividend.paymentDate} /></p>
      <p>{m.preSplit} <ReferenceDate lang={lang} date={split.date} /> · {split.ratio} {m.splitRatio}.</p>
      <a className="market-company-link" href={dividend.source}>{m.dividendSource} · <ReferenceDate lang={lang} date={dividend.announcedAt} /></a>
    </div>
  </div>;
}
