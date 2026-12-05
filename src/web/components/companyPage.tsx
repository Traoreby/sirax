import { useEffect, useState } from 'react';
import { copy, url } from '../../content';
import { companyProfile } from '../../config/marketCompanies';
import type { CompanyProfile } from '../../config/marketCompanies';
import { sonatelContent } from '../../config/sonatelContent';
import type { AccountServices } from '../../core/services';
import type { WalletServices } from '../../core/wallet';
import { companyLoginPath } from '../companyRoute';
import { Button, ButtonLink, Icon } from './shared';
import { Notice } from './fields';
import { WalletLayout } from './walletLayout';
import type { LocaleProps } from './types';

const messages = {
  fr: {
    back: 'Retour au Marché BRVM', portfolio: 'Mon portefeuille', other: 'Autres sociétés', navigation: 'Sections de la fiche',
    presentation: 'Présentation de la société', quotes: 'Informations boursières', finances: 'Informations financières',
    history: 'Historique et évolution du titre', documents: 'Documents officiels',
    priceFields: ['Dernier cours', 'Variation journalière', 'Ouverture', 'Plus haut', 'Plus bas', 'Volume échangé', 'Dernière cotation'],
    businessHistory: 'Repères historiques', presence: 'Implantation et filiales', services: 'Offres et services', businessSource: 'Orange Business Sénégal',
    quotesUnavailable: 'Cotations indisponibles', quoteStatus: 'En attente d’une source de cotations autorisée.',
    historyUnavailable: 'Le graphique des cours sera disponible après intégration d’un historique autorisé.', reports: 'Consulter les rapports sur le site de la BRVM',
    reportsInfo: 'La BRVM publie les états financiers, les rapports d’activité et les communiqués de Sonatel.',
    split: 'Fractionnement', splitRatio: 'actions nouvelles pour une ancienne', splitSource: 'Avis de fractionnement · BRVM',
    annual: 'Résultats annuels consolidés', interim: 'Résultats consolidés sur neuf mois', unit: 'milliards de FCFA',
    metric: 'Indicateur', revenue: 'Chiffre d’affaires', netIncome: 'Résultat net', operatingIncome: 'Résultat d’exploitation',
    ebitdaal: 'EBITDA après loyers (EBITDAAL)', capex: 'Investissements (CAPEX)',
    asOf: 'Période close le', published: 'Publié le', statements: 'États financiers IFRS · BRVM', release: 'Communiqué du Groupe Sonatel',
    interimSource: 'Rapport d’activité · BRVM', annualComparison: 'Évolution annuelle',
    dividend: 'Dividende net par action', fiscalYear: 'Exercice', perShare: 'FCFA par action', payment: 'Mis en paiement le',
    dividendSource: 'Avis de dividende · BRVM', preSplit: 'Montant par action avant le fractionnement d’octobre 2026.',
    profileSource: 'Fiche de l’émetteur · BRVM', officialWebsite: 'Présentation du groupe', corporateHistory: 'Historique de l’entreprise',
    listing: 'Introduction à la BRVM', share: 'Action cotée à la BRVM sous le symbole',
    coming: 'Simulation d’achat à venir',
    loading: 'Vérification de la session…', retry: 'Réessayer',
    missing: 'Cette société ne dispose pas encore d’une fiche vérifiée sur SIRAX.'
  },
  en: {
    back: 'Back to the BRVM market', portfolio: 'My portfolio', other: 'Other companies', navigation: 'Company profile sections',
    presentation: 'Company overview', quotes: 'Market information', finances: 'Financial information',
    history: 'Share history and price performance', documents: 'Official documents',
    priceFields: ['Last close', 'Daily change', 'Open', 'Session high', 'Session low', 'Traded volume', 'Last quote date'],
    businessHistory: 'Company milestones', presence: 'Markets and subsidiaries', services: 'Products and services', businessSource: 'Orange Business Senegal',
    quotesUnavailable: 'Quotes unavailable', quoteStatus: 'Awaiting an authorised source of market quotes.',
    historyUnavailable: 'A price chart will be available once an authorised price history is integrated.', reports: 'View reports on the BRVM website',
    reportsInfo: 'The BRVM publishes Sonatel’s financial statements, activity reports and announcements.',
    split: 'Share split', splitRatio: 'new shares for each old share', splitSource: 'Share split notice · BRVM',
    annual: 'Consolidated annual results', interim: 'Consolidated nine-month results', unit: 'billion XOF',
    metric: 'Metric', revenue: 'Revenue', netIncome: 'Net income', operatingIncome: 'Operating income',
    ebitdaal: 'EBITDA after leases (EBITDAAL)', capex: 'Capital expenditure (CAPEX)',
    asOf: 'Period ended', published: 'Published on', statements: 'IFRS financial statements · BRVM', release: 'Sonatel Group release',
    interimSource: 'Activity report · BRVM', annualComparison: 'Annual comparison',
    dividend: 'Net dividend per share', fiscalYear: 'Fiscal year', perShare: 'XOF per share', payment: 'Payment date',
    dividendSource: 'Dividend notice · BRVM', preSplit: 'Per-share amount before the October 2026 share split.',
    profileSource: 'BRVM issuer profile', officialWebsite: 'Company overview', corporateHistory: 'Company history',
    listing: 'BRVM listing date', share: 'Share listed on the BRVM under the symbol',
    coming: 'Purchase simulation coming later',
    loading: 'Checking your session…', retry: 'Try again',
    missing: 'This company does not have a verified profile on SIRAX yet.'
  }
} as const;

const sonatelSections = [
  ['company-overview', 'presentation'], ['company-quotes', 'quotes'],
  ['company-financials', 'finances'], ['company-documents', 'documents']
] as const;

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
      else window.location.replace(companyLoginPath(lang, requested?.symbol));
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
  const { split } = sonatelContent;

  useEffect(() => {
    const target = window.location.hash.slice(1);
    if (target === 'company-history' || sonatelSections.some(([id]) => id === target)) {
      document.getElementById(target)?.scrollIntoView();
    }
  }, []);

  return <>
    <nav className="company-shortcuts" aria-label={m.navigation}>
      {sonatelSections.map(([id, label]) => <a key={id} href={'#' + id}>{m[label]}</a>)}
    </nav>
    <p className="wallet-ticker company-quote-status"><Icon name="globe" /><strong>{m.quotesUnavailable}</strong></p>
    <div className="company-grid sonatel-grid">
      <section className="wallet-card company-card" aria-labelledby="company-overview">
        <h2 id="company-overview" tabIndex={-1}>{m.presentation}</h2>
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
      <section className="wallet-card company-card" aria-labelledby="company-quotes">
        <h2 id="company-quotes" tabIndex={-1}>{m.quotes}</h2>
        <p>{m.share} <strong>{profile.symbol}</strong>.</p>
        <p><strong>{m.listing}</strong> · <ReferenceDate lang={lang} date={profile.listingDate} /></p>
        <p className="sonatel-quote-note" id="sonatel-quote-note">{m.quoteStatus}</p>
        <dl className="company-quote-list" aria-describedby="sonatel-quote-note">
          {m.priceFields.map(label => <div key={label}><dt>{label}</dt><dd aria-label={m.quotesUnavailable}>—</dd></div>)}
        </dl>
        <div className="sonatel-share-history">
          <h3 id="company-history" tabIndex={-1}>{m.history}</h3>
          <p><strong>{m.split}</strong> · <ReferenceDate lang={lang} date={split.date} /> · {split.ratio} {m.splitRatio}.</p>
          <p>{m.historyUnavailable}</p>
          <div className="company-sources">
            <a className="market-company-link" href={profile.sources.listing}>{m.profileSource}</a>
            <a className="market-company-link" href={split.source}>{m.splitSource}</a>
          </div>
        </div>
      </section>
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
      <p>{m.coming}</p>
    </div>
  </>;
}

function ReferenceDate({ lang, date }: LocaleProps & { date: string }) {
  const formatter = new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' });
  return <time dateTime={date}>{formatter.format(new Date(date + 'T00:00:00Z'))}</time>;
}

function SonatelFinancials({ lang }: LocaleProps) {
  const m = messages[lang];
  const { annual, interim, dividend } = sonatelContent;
  const annualMetrics = ['revenue', 'netIncome', 'operatingIncome', 'ebitdaal', 'capex'] as const;
  const interimMetrics = ['revenue', 'netIncome', 'ebitdaal'] as const;
  const amount = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const percent = new Intl.NumberFormat(lang, { style: 'percent', signDisplay: 'always', maximumFractionDigits: 1 });

  return <div className="sonatel-financials">
    <h3 id="sonatel-annual">{m.annual}</h3>
    <p>{m.unit} · {m.published} <ReferenceDate lang={lang} date={annual.publishedAt} /></p>
    <table className="sonatel-annual-table" aria-labelledby="sonatel-annual">
      <thead><tr><th scope="col">{m.metric}</th>{annual.periods.map(period => <th key={period.year} scope="col">{period.year}</th>)}</tr></thead>
      <tbody>{annualMetrics.map(metric => <tr key={metric}>
        <th scope="row">{m[metric]}</th>
        {annual.periods.map(period => <td key={period.year}>{amount.format(period[metric])}</td>)}
      </tr>)}</tbody>
    </table>
    <div className="company-sources">
      <a className="market-company-link" href={annual.statements}>{m.statements}</a>
      <a className="market-company-link" href={annual.release}>{m.release}</a>
    </div>
    <h3>{m.annualComparison} · 2024–2025</h3>
    {(['revenue', 'netIncome'] as const).map(metric => {
      const max = Math.max(...annual.periods.map(period => period[metric]));
      const change = metric === 'revenue' ? annual.revenueChange : annual.netIncomeChange;
      return <figure key={metric} className="sonatel-finance-chart">
        <figcaption><strong>{m[metric]}</strong> · {percent.format(change / 100)}</figcaption>
        {annual.periods.map(period => <div className="sonatel-chart-row" key={period.year}>
          <span>{period.year}</span><span className="sonatel-chart-track" aria-hidden="true">
            <span style={{ width: `${100 * period[metric] / max}%` }} />
          </span><strong>{amount.format(period[metric])} {m.unit}</strong>
        </div>)}
      </figure>;
    })}
    <h3>{m.interim}</h3>
    <p>{m.asOf} <ReferenceDate lang={lang} date={interim.periodEnd} /> · {m.published} <ReferenceDate lang={lang} date={interim.publishedAt} /></p>
    <dl className="company-quote-list sonatel-interim">
      {interimMetrics.map(metric => <div key={metric}><dt>{m[metric]}</dt><dd>{amount.format(interim[metric])} {m.unit}</dd></div>)}
    </dl>
    <a className="market-company-link" href={interim.source}>{m.interimSource}</a>
    <h3>{m.dividend} · {m.fiscalYear} {dividend.year}</h3>
    <p><strong>{amount.format(dividend.netPerShare)} {m.perShare}</strong> · {m.payment} <ReferenceDate lang={lang} date={dividend.paymentDate} /></p>
    <p>{m.preSplit}</p>
    <a className="market-company-link" href={dividend.source}>{m.dividendSource} · <ReferenceDate lang={lang} date={dividend.announcedAt} /></a>
  </div>;
}
