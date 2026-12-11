import { useEffect, useState } from 'react';
import { copy, url } from '../../content';
import { companyProfile } from '../../config/marketCompanies';
import type { CompanyProfile } from '../../config/marketCompanies';
import { sonatelContent } from '../../config/sonatelContent';
import type { AccountServices } from '../../core/services';
import type { WalletServices } from '../../core/wallet';
import { catalogueSectors, catalogueSegments, catalogueStatuses, marketSymbol } from '../../core/market';
import type { CatalogueIssuer, MarketServices, MarketSnapshot } from '../../core/market';
import { companyLoginPath, rememberSonatelAnchor, sonatelAnchor, sonatelSectionIds } from '../companyRoute';
import { Button, ButtonLink, Icon } from './shared';
import { CompanyFinancials } from './companyFinancials';
import { CompanyMarketHistory } from './companyMarketHistory';
import { CompanyDocuments } from './companyDocuments';
import { Notice } from './fields';
import { WalletLayout } from './walletLayout';
import type { LocaleProps } from './types';

const messages = {
  fr: {
    back: 'Retour au Marché BRVM', portfolio: 'Mon portefeuille', other: 'Autres sociétés', navigation: 'Sections de la fiche',
    presentation: 'Présentation de la société', quotes: 'Informations boursières', finances: 'Informations financières',
    documents: 'Documents officiels',
    lastClose: 'Dernier cours de clôture', dailyChange: 'Variation journalière', unavailable: 'Indisponible',
    ticker: 'Symbole', exchange: 'Marché', currency: 'Devise', session: 'État de la séance',
    quoteTimestamp: 'Dernière cotation (date et heure)', dailyChangeUnit: 'Montant en XOF et pourcentage',
    quoteDetails: 'Autres données de cotation', value: 'Valeur',
    quoteDescriptions: ['Clôture de la séance précédente', 'Prix à l’ouverture', 'Prix maximum de la séance', 'Prix minimum de la séance', 'Nombre d’actions échangées', 'Montant des transactions en XOF'],
    previousClose: 'Cours précédent', opening: 'Ouverture', high: 'Plus haut', low: 'Plus bas', volume: 'Volume échangé', tradedValue: 'Valeur échangée',
    events: 'Événements boursiers', dividendDetail: 'Consulter le dividende dans Informations financières',
    exDividend: 'Détachement du dividende 2025', dividendNotice: 'Avis de dividende · BRVM',
    simulations: 'Simulations d’achat et de vente', simulationsUnavailable: 'Les simulations nécessitent des cours fiables. Elles seront virtuelles et ne transmettront aucun ordre réel à la BRVM.',
    overview: 'Présentation générale', founded: 'Création', origin: 'Pays d’origine', sector: 'Secteur',
    businessHistory: 'Historique et développement', presence: 'Implantation et filiales', services: 'Activités et services', businessSource: 'Orange Business Sénégal',
    quotesUnavailable: 'Cotations indisponibles', quoteStatus: 'En attente d’une source de cotations autorisée.',
    split: 'Fractionnement', splitRatio: 'actions nouvelles pour une ancienne', splitSource: 'Avis de fractionnement · BRVM',
    metric: 'Indicateur',
    profileSource: 'Fiche de l’émetteur · BRVM', officialWebsite: 'Présentation du groupe', corporateHistory: 'Historique de l’entreprise',
    listing: 'Introduction à la BRVM',
    loading: 'Vérification de la session…', retry: 'Réessayer',
    missing: 'Cette société ne dispose pas encore d’une fiche vérifiée sur SIRAX.'
  },
  en: {
    back: 'Back to the BRVM market', portfolio: 'My portfolio', other: 'Other companies', navigation: 'Company profile sections',
    presentation: 'Company overview', quotes: 'Market information', finances: 'Financial information',
    documents: 'Official documents',
    lastClose: 'Last close', dailyChange: 'Daily change', unavailable: 'Unavailable',
    ticker: 'Ticker', exchange: 'Exchange', currency: 'Currency', session: 'Session status',
    quoteTimestamp: 'Last quote (date and time)', dailyChangeUnit: 'Amount in XOF and percentage',
    quoteDetails: 'Other quote data', value: 'Value',
    quoteDescriptions: ['Previous session’s closing price', 'Price at the open', 'Highest price in the session', 'Lowest price in the session', 'Number of shares traded', 'Total value traded in XOF'],
    previousClose: 'Previous close', opening: 'Open', high: 'Session high', low: 'Session low', volume: 'Traded volume', tradedValue: 'Traded value',
    events: 'Market events', dividendDetail: 'See the dividend in Financial information',
    exDividend: '2025 ex-dividend date', dividendNotice: 'Dividend notice · BRVM',
    simulations: 'Buy and sell simulations', simulationsUnavailable: 'Simulations require reliable prices. They will be virtual and will submit no real orders to the BRVM.',
    overview: 'At a glance', founded: 'Founded', origin: 'Country of origin', sector: 'Sector',
    businessHistory: 'History and development', presence: 'Markets and subsidiaries', services: 'Activities and services', businessSource: 'Orange Business Senegal',
    quotesUnavailable: 'Quotes unavailable', quoteStatus: 'Awaiting an authorised source of market quotes.',
    split: 'Share split', splitRatio: 'new shares for each old share', splitSource: 'Share split notice · BRVM',
    metric: 'Metric',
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
      {profile && <CompanySections key={profile.symbol} lang={lang} profile={profile} marketPath={marketPath} market={market} />}
    </div>
  </WalletLayout>;
}

function CompanySections({ lang, profile, marketPath, market }: LocaleProps & {
  profile: CompanyProfile | CatalogueIssuer; marketPath: string; market?: MarketServices;
}) {
  const m = messages[lang];
  const [anchor, setAnchor] = useState(() => sonatelAnchor(typeof window === 'undefined' ? '' : window.location.hash));

  useEffect(() => {
    const readAnchor = () => setAnchor(sonatelAnchor(window.location.hash));
    readAnchor();
    window.addEventListener('hashchange', readAnchor);
    return () => window.removeEventListener('hashchange', readAnchor);
  }, []);

  useEffect(() => {
    if (!anchor) return;
    const heading = document.getElementById(anchor.slice(1));
    heading?.focus({ preventScroll: true });
    if (anchor === '#company-history') heading?.scrollIntoView();
    else document.getElementById('company-sections')?.scrollIntoView({ block: 'nearest' });
  }, [anchor]);

  const catalogue = 'id' in profile ? profile : undefined;
  const sonatel = 'sources' in profile ? profile : undefined;
  const activeSection = anchor === '#company-history' ? '#company-quotes' : anchor || '#company-overview';
  return <>
    <nav className="company-shortcuts" id="company-sections" aria-label={m.navigation}>
      {sonatelSectionIds.map(id => <a key={id} href={'#' + id}
        aria-current={activeSection === '#' + id ? 'location' : undefined}>{m[sonatelSectionLabels[id]]}</a>)}
    </nav>
    <div className="sonatel-grid">
      {activeSection === '#company-overview' && (sonatel ? <SonatelOverview lang={lang} profile={sonatel} />
        : catalogue && <CatalogueOverview lang={lang} issuer={catalogue} />)}
      {activeSection === '#company-quotes' && (sonatel ? <SonatelMarket lang={lang} profile={sonatel} market={market} />
        : catalogue && <CatalogueMarket lang={lang} issuer={catalogue} />)}
      {activeSection === '#company-financials' && <CompanyFinancials key={profile.symbol} lang={lang} symbol={profile.symbol} />}
      {activeSection === '#company-documents' && <CompanyDocuments key={profile.symbol} lang={lang} symbol={profile.symbol} company={profile.name} archive={sonatel?.sources.reports} loadArchive={catalogue ? market?.companyArchive : undefined} />}
    </div>
    <div className="wallet-card company-footer">
      <a className="market-company-link" href={marketPath + '#market-catalogue-title'}>{m.other}</a>
    </div>
  </>;
}

export function CatalogueOverview({ lang, issuer }: LocaleProps & { issuer: CatalogueIssuer }) {
  const m = messages[lang];
  const country = new Intl.DisplayNames(lang, { type: 'region' }).of(issuer.country);
  const fr = lang === 'fr';
  return <section className="wallet-card company-card sonatel-overview" aria-labelledby="company-overview">
    <h2 id="company-overview" tabIndex={-1}>{m.presentation}</h2>
    <dl className="sonatel-company-facts">
      <div><dt>{m.ticker}</dt><dd>{issuer.symbol}</dd></div>
      <div><dt>{m.origin}</dt><dd>{country}</dd></div>
      <div><dt>{m.sector}</dt><dd>{catalogueSectors[issuer.sector][lang]}</dd></div>
      <div><dt>{fr ? 'Compartiment' : 'Segment'}</dt><dd>{catalogueSegments[issuer.segment][lang]}</dd></div>
      <div><dt>{fr ? 'Statut de cotation' : 'Listing status'}</dt><dd>{catalogueStatuses[issuer.status][lang]}
        {issuer.statusSince && <> · <ReferenceDate lang={lang} date={issuer.statusSince} /></>}</dd></div>
      <div><dt>{m.listing}</dt><dd>{issuer.listingDate ? <ReferenceDate lang={lang} date={issuer.listingDate} /> : m.unavailable}</dd></div>
    </dl>
    <p>{issuer.overview?.[lang] ?? (fr ? 'Description vérifiée indisponible.' : 'Verified company description unavailable.')}</p>
    <p><a href={issuer.source} className="market-company-link">{fr ? 'Référence BRVM' : 'BRVM reference'}</a>
      {' · '}<ReferenceDate lang={lang} date={issuer.observedOn} /></p>
    {issuer.detailSource && <p><a href={issuer.detailSource} className="market-company-link">{m.profileSource}</a></p>}
    {issuer.website && <p><a href={issuer.website} className="market-company-link">{fr ? 'Site de la société' : 'Company website'}</a></p>}
  </section>;
}

function CatalogueMarket({ lang, issuer }: LocaleProps & { issuer: CatalogueIssuer }) {
  const m = messages[lang];
  const fr = lang === 'fr';
  return <section className="wallet-card company-card" aria-labelledby="company-quotes">
    <h2 id="company-quotes" tabIndex={-1}>{m.quotes}</h2>
    <p role="status">{m.quotesUnavailable}{' · '}{m.quoteStatus}</p>
    {issuer.status === 'suspended' && <p>{fr ? 'Cotation suspendue' : 'Listing suspended'}</p>}
    {issuer.sessionStatus === 'not_quoted' && <p>{fr ? 'Non coté le' : 'Not quoted on'}{' '}
      <ReferenceDate lang={lang} date={issuer.observedOn} /></p>}
    {issuer.status === 'listed' && <p><a className="market-company-link"
      href={url(lang, 'simulationCompany') + '?symbol=' + encodeURIComponent(issuer.symbol)}>
      {fr ? 'Consulter la fiche dans le marché simulé' : 'Open the simulated market profile'}</a></p>}
  </section>;
}

export function SonatelOverview({ lang, profile }: LocaleProps & { profile: CompanyProfile }) {
  const m = messages[lang];
  return <section className="wallet-card company-card sonatel-overview" aria-labelledby="company-overview">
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
  </section>;
}

function SonatelMarket({ lang, profile, market }: LocaleProps & { profile: CompanyProfile; market?: MarketServices }) {
  const m = messages[lang];
  const [snapshot, setSnapshot] = useState<MarketSnapshot | null>();
  const [loadError, setLoadError] = useState(false);
  useEffect(() => {
    let current = true;
    if (market) void market.read().then(data => {
      if (current) setSnapshot(data);
    }).catch(() => { if (current) setLoadError(true); });
    return () => { current = false; };
  }, [market]);
  const quote = snapshot?.equities?.find(equity => equity.symbol === profile.symbol)?.quote;
  const loading = Boolean(market) && snapshot === undefined && !loadError;
  const formatXof = new Intl.NumberFormat(lang, { style: 'currency', currency: 'XOF', currencyDisplay: 'code' });
  const formatPercent = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 4, signDisplay: 'exceptZero' });
  const closing = lang === 'fr' ? 'Clôture officielle' : 'Official close';
  return <>
    <p className="wallet-ticker company-quote-status" role="status"><Icon name="globe" />
      <strong>{quote ? closing : loading ? (lang === 'fr' ? 'Chargement des cotations…' : 'Loading quotes…') : m.quotesUnavailable}</strong>
    </p>
    <section className="wallet-card company-card sonatel-market-summary" aria-labelledby="company-quotes">
      <h2 id="company-quotes" tabIndex={-1}>{m.quotes}</h2>
      <dl className="sonatel-market-identity">
        <div><dt>{m.ticker}</dt><dd>{profile.symbol}</dd></div>
        <div><dt>{m.exchange}</dt><dd>BRVM</dd></div>
        <div><dt>{m.currency}</dt><dd>XOF</dd></div>
        <div><dt>{m.listing}</dt><dd><ReferenceDate lang={lang} date={profile.listingDate} /></dd></div>
      </dl>
      {loadError && <Notice tone="error">{copy[lang].serviceError}</Notice>}
      {quote && snapshot ? <a className="market-company-link" href={snapshot.source.url}>{snapshot.source.name}</a>
        : !loading && !loadError && <p className="sonatel-market-note">{m.quoteStatus}</p>}
      <dl className="sonatel-market-headlines">
        <div><dt>{m.lastClose}</dt><dd>{quote?.price == null ? m.unavailable : formatXof.format(quote.price)}</dd></div>
        <div><dt>{m.dailyChange}</dt><dd>{quote?.changePercent == null ? m.unavailable : formatPercent.format(quote.changePercent / 100)}</dd></div>
      </dl>
      <dl className="company-quote-list sonatel-market-reference">
        <div><dt>{m.quoteTimestamp}</dt><dd>{quote ? <><ReferenceDate lang={lang} date={quote.date} />
          {snapshot?.reference.timestamp && ' · ' + new Intl.DateTimeFormat(lang, {
            timeStyle: 'short', timeZone: 'UTC'
          }).format(new Date(snapshot.reference.timestamp)) + ' UTC'}</> : m.unavailable}</dd></div>
        <div><dt>{m.session}</dt><dd>{quote && snapshot?.session === 'closed' ? closing : m.unavailable}</dd></div>
      </dl>
      <a className="market-company-link" href={profile.sources.listing}>{m.profileSource}</a>
      <div className="sonatel-market-simulations">
        <h3>{m.simulations}</h3>
        <p>{m.simulationsUnavailable}</p>
      </div>
    </section>
    <SonatelMarketDetails lang={lang} symbol={profile.symbol} volume={quote?.volume} />
  </>;
}

function ReferenceDate({ lang, date }: LocaleProps & { date: string }) {
  const formatter = new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' });
  return <time dateTime={date}>{formatter.format(new Date(date + 'T00:00:00Z'))}</time>;
}

function SonatelMarketDetails({ lang, symbol, volume }: LocaleProps & { symbol: string; volume?: number | null }) {
  const m = messages[lang];
  const { split, dividendEvent } = sonatelContent;
  const indicators = [m.previousClose, m.opening, m.high, m.low, m.volume, m.tradedValue];

  return <div className="wallet-card company-card sonatel-market-details" role="group" aria-labelledby="company-quotes">
    <h3 id="sonatel-quote-table">{m.quoteDetails}</h3>
    <table className="sonatel-quote-table" aria-labelledby="sonatel-quote-table">
      <thead><tr><th scope="col">{m.metric}</th><th scope="col">{m.value}</th></tr></thead>
      <tbody>{indicators.map((label, index) => <tr key={label}>
        <th scope="row">{label}<span>{m.quoteDescriptions[index]}</span></th>
        <td>{label === m.volume && volume != null ? new Intl.NumberFormat(lang).format(volume) : m.unavailable}</td>
      </tr>)}</tbody>
    </table>
    <CompanyMarketHistory lang={lang} symbol={symbol} splits={[split]} />
    <div className="sonatel-market-block sonatel-market-events">
      <h3>{m.events}</h3>
      <p><strong>{m.split}</strong> · <ReferenceDate lang={lang} date={split.date} /></p>
      <p>{split.ratio} {m.splitRatio}.</p>
      <a className="market-company-link" href={split.source}>{m.splitSource}</a>
      <p className="sonatel-event-date"><strong>{m.exDividend}</strong> · <ReferenceDate lang={lang} date={dividendEvent.date} /></p>
      <div className="company-sources">
        <a className="market-company-link" href={dividendEvent.source}>{m.dividendNotice}</a>
        <a className="market-company-link" href="#company-financials">{m.dividendDetail}</a>
      </div>
    </div>
  </div>;
}
