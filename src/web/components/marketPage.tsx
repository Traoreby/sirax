import { useEffect, useState } from 'react';
import { copy } from '../../content';
import type { Locale } from '../../content';
import { companyCatalogue, companyProfile } from '../../config/marketCompanies';
import { catalogueSegments, catalogueStatuses, filterMarketEquities, marketIndices, marketMovers, marketPageSize } from '../../core/market';
import type { CatalogueIssuer, MarketDirection, MarketEquity, MarketReference, MarketServices, MarketSnapshot } from '../../core/market';
import type { AccountServices } from '../../core/services';
import type { WalletServices } from '../../core/wallet';
import { accountPath } from '../accountFlow';
import { companyUrl } from '../companyRoute';
import { marketCopy } from '../marketCopy';
import { Button, ButtonLink, Icon } from './shared';
import { Notice } from './fields';
import { WalletLayout } from './walletLayout';
import type { LocaleProps } from './types';

type MarketState = { status: 'loading' | 'unavailable' | 'error' } | { status: 'ready'; snapshot: MarketSnapshot };

function marketFormat(lang: Locale) {
  const m = marketCopy[lang];
  const number = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
  const currency = new Intl.NumberFormat(lang, { style: 'currency', currency: 'XOF', maximumFractionDigits: 2 });
  const signed = new Intl.NumberFormat(lang, { signDisplay: 'exceptZero', maximumFractionDigits: 2 });
  const day = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeZone: 'UTC' });
  const dated = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
  return {
    number: (value: number | null | undefined) => value == null ? '—' : number.format(value),
    currency: (value: number | null | undefined) => value == null ? '—' : currency.format(value),
    points: (value: number | null | undefined) => value == null ? '—' : signed.format(value) + ' ' + m.points,
    percent: (value: number | null | undefined) => value == null ? '—' : signed.format(value) + '\u00a0%',
    date(reference?: MarketReference | null, withTime = false) {
      if (!reference) return m.unavailable;
      const timestamp = withTime && reference.timestamp ? new Date(reference.timestamp) : null;
      if (timestamp && Number.isFinite(timestamp.valueOf())) return dated.format(timestamp) + ' UTC';
      const date = new Date(reference.date + 'T00:00:00Z');
      return Number.isFinite(date.valueOf()) ? day.format(date) : m.unavailable;
    }
  };
}

function marketTone(change: number | null | undefined) {
  return change == null || change === 0 ? undefined : change > 0 ? 'up' : 'down';
}

type Format = ReturnType<typeof marketFormat>;
const noEquities: readonly MarketEquity[] = [];

function Movers({ title, equities, message, format }: {
  title: string; equities: readonly MarketEquity[]; message: string; format: Format;
}) {
  return <section className="wallet-card market-movers">
    <h2>{title}</h2>
    {equities.length ? <ul>{equities.map(equity => <li key={equity.symbol}>
      <span><strong>{equity.symbol}</strong><small>{equity.name}</small></span>
      <span>{format.currency(equity.quote?.price)}</span>
      <strong data-direction={marketTone(equity.quote?.changePercent)}>{format.percent(equity.quote?.changePercent)}</strong>
    </li>)}</ul> : <p>{message}</p>}
  </section>;
}

function Catalogue({ lang, snapshot, format, loading, sessionReady, issuers }: LocaleProps & {
  snapshot?: MarketSnapshot; format: Format; loading: boolean; sessionReady: boolean; issuers: readonly CatalogueIssuer[];
}) {
  const m = marketCopy[lang];
  const [query, setQuery] = useState('');
  const [sector, setSector] = useState('');
  const [segment, setSegment] = useState('');
  const [listingStatus, setListingStatus] = useState('');
  const fr = lang === 'fr';
  const [direction, setDirection] = useState<MarketDirection>('');
  const [page, setPage] = useState(1);
  const catalogue = sessionReady ? companyCatalogue(snapshot?.equities, issuers) : undefined;
  const equities = catalogue ?? noEquities;
  const changesAvailable = equities.some(equity => equity.quote?.date === snapshot?.reference.date && equity.quote?.changePercent != null);
  const sectors = [...new Map(equities.flatMap(equity => equity.sector ? [[equity.sector.id, equity.sector[lang]] as const] : []))]
    .sort((a, b) => a[1].localeCompare(b[1], lang));
  const filtered = filterMarketEquities(equities.filter(equity => (!segment || equity.issuer?.segment === segment) &&
    (!listingStatus || equity.issuer?.status === listingStatus)), query, sector, direction, snapshot?.reference.date ?? '', lang);
  const pages = Math.max(1, Math.ceil(filtered.length / marketPageSize));
  const current = Math.min(page, pages);
  const rows = filtered.slice((current - 1) * marketPageSize, current * marketPageSize);
  const message = loading ? m.loadingCatalogue : !catalogue ? m.unavailableCatalogue : equities.length ? m.noResults : m.emptyCatalogue;

  function profileLink(equity: MarketEquity) {
    return equity.issuer || companyProfile(equity.symbol)
      ? <a className="market-company-link" href={companyUrl(lang, equity.symbol)}
          aria-label={`${m.viewProfile} · ${equity.name}`}>{m.viewProfile}</a>
      : m.upcoming;
  }

  return <section className="wallet-card market-catalogue" aria-labelledby="market-catalogue-title">
    <h2 id="market-catalogue-title" tabIndex={-1}>{m.catalogue}</h2>
    {catalogue?.length && !snapshot?.equities?.length ? <p className="market-catalogue-note">{m.verifiedProfiles}</p> : null}
    <div className="market-filter">
      <label className="market-search">{m.search}
        <input type="search" className="field-control" value={query} disabled={!catalogue}
          onChange={event => { setQuery(event.currentTarget.value); setPage(1); }} />
      </label>
      <label>{m.sector}<select className="field-control" value={sector} disabled={!sectors.length}
        onChange={event => { setSector(event.currentTarget.value); setPage(1); }}>
        <option value="">{m.allSectors}</option>
        {sectors.map(([id, name]) => <option value={id} key={id}>{name}</option>)}
      </select></label>
      <label>{fr ? 'Compartiment' : 'Segment'}<select className="field-control" value={segment} disabled={!issuers.length}
        onChange={event => { setSegment(event.currentTarget.value); setPage(1); }}>
        <option value="">{fr ? 'Tous les compartiments' : 'All segments'}</option>
        {Object.entries(catalogueSegments).map(([id,label]) => <option key={id} value={id}>{label[lang]}</option>)}
      </select></label>
      <label>{fr ? 'Statut de cotation' : 'Listing status'}<select className="field-control" value={listingStatus} disabled={!issuers.length}
        onChange={event => { setListingStatus(event.currentTarget.value); setPage(1); }}>
        <option value="">{fr ? 'Tous les statuts' : 'All statuses'}</option>
        {Object.entries(catalogueStatuses).map(([id,label]) => <option key={id} value={id}>{label[lang]}</option>)}
      </select></label>
      <label>{m.variation}<select className="field-control" value={direction} disabled={!changesAvailable}
        onChange={event => { setDirection(event.currentTarget.value as MarketDirection); setPage(1); }}>
        <option value="">{m.allChanges}</option><option value="up">{m.up}</option>
        <option value="down">{m.down}</option><option value="flat">{m.flat}</option>
      </select></label>
    </div>
    <div className="market-table table-scroll" tabIndex={0} role="region" aria-label={m.catalogue}>
      <table><thead><tr>{[m.company, m.symbol, m.last, m.variation, m.volume, m.date, m.fiche]
        .map(heading => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
        <tbody>{rows.map(equity => <tr key={equity.symbol}>
          <th scope="row">{equity.name}{equity.issuer && <small className="market-issuer-status">{catalogueSegments[equity.issuer.segment][lang]} · {catalogueStatuses[equity.issuer.status][lang]}</small>}</th><td>{equity.symbol}</td>
          <td>{format.currency(equity.quote?.price)}</td>
          <td data-direction={marketTone(equity.quote?.changePercent)}>{format.percent(equity.quote?.changePercent)}</td>
          <td>{format.number(equity.quote?.volume)}</td><td>{format.date(equity.quote)}</td><td>{profileLink(equity)}</td>
        </tr>)}</tbody>
      </table>
    </div>
    {rows.length > 0 && <ul className="market-mobile-equities">{rows.map(equity => <li key={equity.symbol}>
      <details><summary>
        <span><strong>{equity.name}</strong><small>{equity.symbol}</small>{equity.issuer &&
          <small>{catalogueSegments[equity.issuer.segment][lang]} · {catalogueStatuses[equity.issuer.status][lang]}</small>}</span>
        <span>{format.currency(equity.quote?.price)}<small data-direction={marketTone(equity.quote?.changePercent)}>
          {format.percent(equity.quote?.changePercent)}</small></span><Icon name="chevron" />
      </summary><dl>
        <div><dt>{m.volume}</dt><dd>{format.number(equity.quote?.volume)}</dd></div>
        <div><dt>{m.date}</dt><dd>{format.date(equity.quote)}</dd></div>
        <div><dt>{m.fiche}</dt><dd>{profileLink(equity)}</dd></div>
      </dl></details>
    </li>)}</ul>}
    {!rows.length && <div className="market-empty" role="status"><Icon name="layers" /><strong>{message}</strong></div>}
    <div className="market-pagination">
      <Button kind="outline" icon={false} disabled={current <= 1} onClick={() => setPage(current - 1)}>{m.previous}</Button>
      {catalogue && <span aria-live="polite">{m.page(current, pages)}</span>}
      <Button kind="outline" icon={false} disabled={current >= pages} onClick={() => setPage(current + 1)}>{m.next}</Button>
    </div>
  </section>;
}

export function MarketPage({ lang, account, wallet, market }: LocaleProps & {
  account?: AccountServices; wallet?: WalletServices; market?: MarketServices;
}) {
  const m = marketCopy[lang];
  const [state, setState] = useState<MarketState>({ status: 'loading' });
  const [sessionReady, setSessionReady] = useState(false);
  const [issuers, setIssuers] = useState<readonly CatalogueIssuer[]>([]);
  const [catalogueError, setCatalogueError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const [revision, setRevision] = useState(0);
  const login = accountPath(lang, 'login', 'market');
  useEffect(() => {
    if (!account) return;
    let active = true;
    const unsubscribe = wallet?.onAccountChanged(() => {
      active = false;
      setSessionReady(false);
      setIssuers([]);
      setCatalogueError(false);
      setState({ status: 'loading' });
      setRevision(value => value + 1);
    });
    async function load(services: AccountServices) {
      try {
        const signedIn = await services.signedIn();
        if (!active) return;
        if (!signedIn) { window.location.replace(login); return; }
        setSessionReady(true);
        void market?.catalogue?.().then(entries => { if (active) setIssuers(entries); })
          .catch(() => { if (active) setCatalogueError(true); });
        const snapshot = await market?.read();
        if (active) setState(snapshot ? { status: 'ready', snapshot } : { status: 'unavailable' });
      } catch {
        if (active) setState({ status: 'error' });
      }
    }
    void load(account);
    return () => { active = false; unsubscribe?.(); };
  }, [account, wallet, market, login, revision]);

  async function signOut() {
    if (!account || busy) return;
    setBusy(true);
    setLogoutError(false);
    try {
      await account.signOut();
      window.location.replace(login);
    } catch {
      setBusy(false);
      setLogoutError(true);
    }
  }

  const snapshot = sessionReady && state.status === 'ready' ? state.snapshot : undefined;
  const format = marketFormat(lang);
  const movers = snapshot?.equities && snapshot.coverage !== 'pilot'
    ? marketMovers(snapshot.equities, snapshot.reference.date) : null;
  const metrics = [
    [m.coverage, format.number(snapshot?.equities?.length)],
    [m.volume, snapshot?.volume == null ? '—' : format.number(snapshot.volume) + ' ' + m.volumeUnit],
    [m.value, format.currency(snapshot?.tradedValue)],
    [m.up, format.number(movers?.up)],
    [m.down, format.number(movers?.down)]
  ];

  return <WalletLayout lang={lang} page="market" sessionReady={sessionReady} busy={busy} signOut={signOut}>
    <div className="market-page">
      <section className="wallet-heading market-heading" id="market-heading" tabIndex={-1}>
        <div><h1>{copy[lang].market}</h1><p>{m.intro}</p></div>
        <ButtonLink lang={lang} page="wallet" kind="outline" icon="diagonal">{m.portfolio}</ButtonLink>
      </section>
      <div className="wallet-ticker market-status" aria-live="polite">
        <Icon name="globe" /><strong>{snapshot ? m.officialClose : state.status === 'loading' ? m.loading : m.quotesUnavailable}</strong>
        <span>{m.session} · {snapshot?.session ? m.sessions[snapshot.session] : m.unavailable}</span>
        <span>{m.reference} · {format.date(snapshot?.reference, true)}</span>
        <span>{m.source} · {snapshot ? <a href={snapshot.source.url}>{snapshot.source.name}</a> : m.unknownSource}</span>
      </div>
      {snapshot?.coverage === 'pilot' && <p className="market-catalogue-note">
        {lang === 'fr' ? 'Couverture pilote · Sonatel et BRVM Composite' : 'Pilot coverage · Sonatel and BRVM Composite'}
      </p>}
      {state.status === 'error' && <Notice tone="error">{m.error}{' '}
        <Button kind="quiet" icon={false} onClick={() => {
          setState({ status: 'loading' });
          setRevision(value => value + 1);
        }}>{m.retry}</Button>
      </Notice>}
      {logoutError && <Notice tone="error">{copy[lang].serviceError}</Notice>}
      <section className="market-section">
        <h2>{m.indices}</h2>
        <div className="market-indices" aria-label={m.indices} role="region" tabIndex={0}>
          {marketIndices.map(name => {
            const index = snapshot?.indices[name];
            return <div className="wallet-card market-index" key={name}>
              <h3>{name}</h3><strong>{format.number(index?.level)}</strong>
              <p data-direction={marketTone(index?.changePercent ?? index?.changePoints)}>
                {m.variation} · {format.points(index?.changePoints)} / {format.percent(index?.changePercent)}
              </p><p>{m.date} · {format.date(index)}</p>
            </div>;
          })}
        </div>
      </section>
      <section className="market-section"><h2>{m.overview}</h2>
        <dl className="market-metrics">{metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </section>
      <div className="market-rankings">
        <Movers title={m.gainers} equities={movers?.gainers ?? noEquities}
          message={state.status === 'loading' ? '—' : movers?.up === 0 && movers.hasChanges ? m.noGainers : m.rankingUnavailable} format={format} />
        <Movers title={m.losers} equities={movers?.losers ?? noEquities}
          message={state.status === 'loading' ? '—' : movers?.down === 0 && movers.hasChanges ? m.noLosers : m.rankingUnavailable} format={format} />
      </div>
      {catalogueError && <Notice tone="error">{copy[lang].serviceError}</Notice>}
      <Catalogue lang={lang} issuers={issuers} snapshot={snapshot} format={format} loading={state.status === 'loading'} sessionReady={sessionReady} />
    </div>
  </WalletLayout>;
}
