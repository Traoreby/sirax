import { useEffect, useState } from 'react';
import { copy, url } from '../../content';
import { companyProfile } from '../../config/marketCompanies';
import type { CompanyProfile } from '../../config/marketCompanies';
import { sonatelContent } from '../../config/sonatelContent';
import type { AccountServices } from '../../core/services';
import type { WalletServices } from '../../core/wallet';
import { marketSymbol } from '../../core/market';
import type { CatalogueIssuer, MarketServices, MarketSnapshot } from '../../core/market';
import { companyLoginPath, rememberSonatelAnchor } from '../companyRoute';
import { Button, ButtonLink } from './shared';
import { CompanyMarketHistory } from './companyMarketHistory';
import { Notice } from './fields';
import { WalletLayout } from './walletLayout';
import type { LocaleProps } from './types';

const messages = {
  fr: {
    back:'Retour au Marché BRVM', portfolio:'Mon portefeuille', lastClose:'Dernier cours de clôture',
    dailyChange:'Variation journalière', unavailable:'Indisponible', volume:'Volume échangé',
    quoteTimestamp:'Date de cotation', quotesUnavailable:'Cotations indisponibles',
    quoteStatus:'En attente d’une source de cotations autorisée.',
    loading:'Vérification de la session…', retry:'Réessayer',
    missing:'Cette société ne dispose pas encore d’une fiche vérifiée sur SIRAX.'
  },
  en: {
    back:'Back to the BRVM market', portfolio:'My portfolio', lastClose:'Last close',
    dailyChange:'Daily change', unavailable:'Unavailable', volume:'Traded volume',
    quoteTimestamp:'Quote date', quotesUnavailable:'Quotes unavailable',
    quoteStatus:'Awaiting an authorised source of market quotes.',
    loading:'Checking your session…', retry:'Try again',
    missing:'This company does not have a verified profile on SIRAX yet.'
  }
} as const;

type CompanyState = { status: 'loading' | 'error' } | { status: 'ready'; profile?: CompanyProfile | CatalogueIssuer };

export function CompanyPage({ lang, account, wallet, market }: LocaleProps & {
  account?: AccountServices; wallet?: WalletServices; market?: MarketServices;
}) {
  const m = messages[lang];
  const [state, setState] = useState<CompanyState>({ status: 'loading' });
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const profile = state.status === 'ready' ? state.profile : undefined;
  const marketPath = url(lang, 'market');

  useEffect(() => {
    if (!account) return;
    const requested = marketSymbol(new URLSearchParams(window.location.search).get('symbol'));
    let active = true;
    const unsubscribe = wallet?.onAccountChanged(() => {
      active = false;
      setState({ status: 'loading' });
      setRevision(value => value + 1);
    });
    account.signedIn().then(async signedIn => {
      if (!active) return;
      if (!signedIn) {
        rememberSonatelAnchor(requested ? window.location.hash : '');
        window.location.replace(companyLoginPath(lang, requested));
        return;
      }
      const profile = requested === 'SNTS' ? companyProfile(requested)
        : requested ? await market?.company?.(requested) ?? undefined : undefined;
      if (active) setState({ status: 'ready', profile });
    }).catch(() => { if (active) setState({ status: 'error' }); });
    return () => { active = false; unsubscribe?.(); };
  }, [account, wallet, lang, market, revision]);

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
      {profile && <CompanySections key={profile.symbol} lang={lang} profile={profile} market={market} />}
    </div>
  </WalletLayout>;
}

export function CompanySections({ lang, profile, market }: LocaleProps & {
  profile: CompanyProfile | CatalogueIssuer; market?: MarketServices;
}) {
  const m = messages[lang];
  const fr = lang === 'fr';
  const [snapshot, setSnapshot] = useState<MarketSnapshot | null>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    void market?.read().then(data => { if (active) setSnapshot(data); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [market, attempt]);
  const quote = snapshot?.equities?.find(equity => equity.symbol === profile.symbol)?.quote;
  const loading = !!market && snapshot === undefined && !failed;
  const suspended = 'status' in profile && profile.status === 'suspended';
  const price = new Intl.NumberFormat(lang, {style:'currency', currency:'XOF', currencyDisplay:'code'});
  const percent = new Intl.NumberFormat(lang, {style:'percent', maximumFractionDigits:2, signDisplay:'exceptZero'});
  return <>
    <section className="wallet-card sim-session-details" aria-labelledby="company-quotes">
      <h2 id="company-quotes">{fr ? 'Cotation officielle' : 'Official quote'}</h2>
      <p role="status">{suspended ? (fr ? 'Cotation suspendue' : 'Trading suspended') : loading
        ? (fr ? 'Chargement des cotations…' : 'Loading quotes…') : quote ? (fr ? 'Clôture officielle' : 'Official close') : m.quotesUnavailable}</p>
      {failed && <Notice tone="error">{copy[lang].serviceError}{' '}
        <Button kind="quiet" icon={false} onClick={() => setAttempt(value => value + 1)}>{m.retry}</Button>
      </Notice>}
      <dl className="sim-quote-grid">
        <div><dt>{m.lastClose}</dt><dd>{quote?.price == null ? m.unavailable : price.format(quote.price)}</dd></div>
        <div><dt>{m.dailyChange}</dt><dd>{quote?.changePercent == null ? m.unavailable : percent.format(quote.changePercent/100)}</dd></div>
        <div><dt>{m.volume}</dt><dd>{quote?.volume == null ? m.unavailable : new Intl.NumberFormat(lang).format(quote.volume)}</dd></div>
        <div><dt>{m.quoteTimestamp}</dt><dd>{quote ? quote.date : m.unavailable}</dd></div>
      </dl>
      {quote && snapshot && <a className="market-company-link" href={snapshot.source.url}>{snapshot.source.name}</a>}
      {!loading && !failed && !quote && !suspended && <p>{m.quoteStatus}</p>}
      {!suspended && (!('status' in profile) || profile.status === 'listed') && <a className="button outline"
        href={url(lang,'simulationCompany') + '?symbol=' + encodeURIComponent(profile.symbol)}>
        {fr ? 'Voir dans le marché simulé' : 'View in simulated market'}</a>}
    </section>
    <section className="wallet-card"><CompanyMarketHistory lang={lang} symbol={profile.symbol}
      splits={profile.symbol === 'SNTS' ? [sonatelContent.split] : []} /></section>
  </>;
}
