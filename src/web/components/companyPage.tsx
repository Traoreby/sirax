import { useEffect, useState } from 'react';
import { copy, url } from '../../content';
import { companyProfile } from '../../config/marketCompanies';
import type { CompanyProfile } from '../../config/marketCompanies';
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
    financeFields: ['Chiffre d’affaires', 'Résultat net', 'Dividendes'],
    quotesUnavailable: 'Cotations indisponibles', financesUnavailable: 'Chiffres financiers non intégrés à SIRAX.',
    historyUnavailable: 'Historique des cours indisponible.', reports: 'Consulter les rapports sur le site de la BRVM',
    profileSource: 'Fiche de l’émetteur · BRVM', officialWebsite: 'Présentation du groupe', corporateHistory: 'Historique de l’entreprise',
    listing: 'Introduction à la BRVM', share: 'Action cotée à la BRVM sous le symbole',
    founding: 'Année de création', coming: 'Simulation d’achat à venir',
    loading: 'Vérification de la session…', retry: 'Réessayer',
    missing: 'Cette société ne dispose pas encore d’une fiche vérifiée sur SIRAX.'
  },
  en: {
    back: 'Back to the BRVM market', portfolio: 'My portfolio', other: 'Other companies', navigation: 'Company profile sections',
    presentation: 'Company overview', quotes: 'Market information', finances: 'Financial information',
    history: 'Share history and price performance', documents: 'Official documents',
    priceFields: ['Last close', 'Daily change', 'Open', 'Session high', 'Session low', 'Traded volume', 'Last quote date'],
    financeFields: ['Revenue', 'Net income', 'Dividends'],
    quotesUnavailable: 'Quotes unavailable', financesUnavailable: 'Financial figures are not yet available in SIRAX.',
    historyUnavailable: 'Price history unavailable.', reports: 'View reports on the BRVM website',
    profileSource: 'BRVM issuer profile', officialWebsite: 'Company overview', corporateHistory: 'Company history',
    listing: 'BRVM listing date', share: 'Share listed on the BRVM under the symbol',
    founding: 'Year founded', coming: 'Purchase simulation coming later',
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
  const listingDate = new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' })
    .format(new Date(profile.listingDate + 'T00:00:00Z'));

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
    <div className="company-grid">
      <section className="wallet-card company-card" aria-labelledby="company-overview">
        <h2 id="company-overview" tabIndex={-1}>{m.presentation}</h2>
        <p>{profile.overview[lang]}</p>
        <p>{profile.activities[lang]}</p>
        <p><strong>{m.founding}</strong> · {profile.foundedYear}</p>
        <div className="company-sources">
          <a className="market-company-link" href={profile.sources.overview}>{m.officialWebsite}</a>
          <a className="market-company-link" href={profile.sources.history}>{m.corporateHistory}</a>
        </div>
      </section>
      <section className="wallet-card company-card" aria-labelledby="company-quotes">
        <h2 id="company-quotes" tabIndex={-1}>{m.quotes}</h2>
        <dl className="company-quote-list">{m.priceFields.map(label => <div key={label}><dt>{label}</dt><dd>—</dd></div>)}</dl>
        <div className="sonatel-share-history">
          <h3 id="company-history" tabIndex={-1}>{m.history}</h3>
          <p>{m.share} <strong>{profile.symbol}</strong>.</p>
          <p><strong>{m.listing}</strong> · <time dateTime={profile.listingDate}>{listingDate}</time></p>
          <p>{m.historyUnavailable}</p>
          <a className="market-company-link" href={profile.sources.listing}>{m.profileSource}</a>
        </div>
      </section>
      <section className="wallet-card company-card" aria-labelledby="company-financials">
        <h2 id="company-financials" tabIndex={-1}>{m.finances}</h2><p>{m.financesUnavailable}</p>
        <dl className="market-metrics company-financials">{m.financeFields.map(label => <div key={label}><dt>{label}</dt><dd>—</dd></div>)}</dl>
      </section>
      <section className="wallet-card company-card" aria-labelledby="company-documents">
        <h2 id="company-documents" tabIndex={-1}>{m.documents}</h2>
        <a className="market-company-link" href={profile.sources.reports}>{m.reports}</a>
      </section>
    </div>
    <div className="wallet-card company-footer">
      <a className="market-company-link" href={marketPath + '#market-catalogue-title'}>{m.other}</a>
      <p>{m.coming}</p>
    </div>
  </>;
}
