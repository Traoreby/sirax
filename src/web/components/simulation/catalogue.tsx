import { useEffect, useMemo, useState } from 'react';
import type { Locale } from '../../../content';
import { companyCatalogue } from '../../../config/marketCompanies';
import { catalogueSectors, catalogueSegments, filterMarketEquities, marketPageSize } from '../../../core/market';
import type { CatalogueIssuer, MarketEquity } from '../../../core/market';
import type { SimulationSnapshot } from '../../../../supabase/brvm-simulation/integration/store';
import type { TicketSelection } from './orderTicket';
import { simulationCatalogueSearch, simulationHref } from './navigation';
import trainingCatalogue from '../../../../supabase/brvm-data-pilot/fixtures/catalogue-2026-12-09.json';

type Quotes = SimulationSnapshot['equities'];

// The reference contains public issuer facts only. Live eligibility and quotes come from the market API.
export const trainingDirectory = trainingCatalogue.records.map(({symbol, name, country, sector, segment, status, aliases}) => ({
  id: symbol, symbol, name, country, sector, segment, status, aliases: aliases ?? [],
  source: trainingCatalogue.source, observedOn: trainingCatalogue.observedOn
})) as CatalogueIssuer[];

export function SimulationCatalogue({ lang, issuers, equities, companyPath, failed, loading, routeSearch, checking = false, scope, ordersEnabled = false, onOrder }: {
  lang: Locale; issuers: readonly CatalogueIssuer[]; equities: Quotes; companyPath: string; failed: boolean; loading: boolean; routeSearch: string;
  checking?: boolean; scope?: string; ordersEnabled?: boolean;
  onOrder?: (selection: TicketSelection) => void;
}) {
  const t = (fr: string, en: string) => lang === 'fr' ? fr : en;
  const [selection, setSelection] = useState(() => simulationCatalogueSearch(routeSearch));
  useEffect(() => setSelection(simulationCatalogueSearch(routeSearch)), [routeSearch]);
  const query = selection.get('q') ?? '';
  const sector = selection.get('sector') ?? '';
  const segment = selection.get('segment') ?? '';
  const sort = selection.get('sort') ?? '';
  const favoritesOnly = selection.get('favorites') === '1';
  const favoriteKey = scope ? 'sirax.simulation.favorites.' + scope : undefined;
  const [favorites, setFavorites] = useState<string[]>([]);
  useEffect(() => {
    try {
      const stored: unknown = favoriteKey ? JSON.parse(localStorage.getItem(favoriteKey) ?? '[]') : [];
      setFavorites(Array.isArray(stored) ? stored.filter((symbol): symbol is string => typeof symbol === 'string') : []);
    } catch { setFavorites([]); }
  }, [favoriteKey]);
  function toggleFavorite(symbol: string) {
    const next = favorites.includes(symbol) ? favorites.filter(item => item !== symbol) : [...favorites, symbol];
    setFavorites(next);
    if (favoriteKey) try { localStorage.setItem(favoriteKey, JSON.stringify(next)); } catch { /* Favorites remain available during this visit. */ }
  }
  const requestedPage = Number(selection.get('page'));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  function change(key: string, value: string) {
    const next = new URLSearchParams(selection);
    if (key !== 'page') next.delete('page');
    if (value && !(key === 'page' && value === '1')) next.set(key, value);
    else next.delete(key);
    if (typeof window !== 'undefined') window.history.replaceState(window.history.state, '', simulationHref(window.location.pathname, next));
    setSelection(next);
  }
  const quotes = useMemo(() => new Map(equities.map(quote => [quote.symbol, quote])), [equities]);
  const catalogue = useMemo(() => {
    const published = companyCatalogue(undefined, issuers);
    const known = new Set(published.map(issuer => issuer.symbol));
    const additional: MarketEquity[] = equities.filter(quote => !known.has(quote.symbol)).map(quote => ({
      symbol: quote.symbol, name: quote.name, quote: null, sector: null
    }));
    return [...published, ...additional];
  }, [issuers, equities]);
  const filtered = useMemo(() => {
    const result = filterMarketEquities(catalogue.filter(row => (!segment || row.issuer?.segment === segment) &&
      (!favoritesOnly || favorites.includes(row.symbol))), query, sector, '', '', lang);
    if (sort === 'symbol') result.sort((a,b) => a.symbol.localeCompare(b.symbol));
    if (sort === 'price' || sort === 'change') result.sort((a,b) => {
      const first = quotes.get(a.symbol), second = quotes.get(b.symbol);
      if (!first || !second) return Number(!!second) - Number(!!first);
      return sort === 'price' ? second.close-first.close : second.changePercent-first.changePercent;
    });
    return result;
  }, [catalogue, segment, query, sector, lang, sort, favoritesOnly, favorites, quotes]);
  const pages = Math.max(1, Math.ceil(filtered.length / marketPageSize));
  const current = Math.min(page, pages);
  const rows = filtered.slice((current-1)*marketPageSize, current*marketPageSize);
  const reservedRows = query || sector || segment || favoritesOnly ? 1 : marketPageSize;
  const skeleton = loading ? Array.from({length:Math.max(0,reservedRows-rows.length)}, (_, index) => index) : [];
  const number = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
  const signed = new Intl.NumberFormat(lang, { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
  const unavailable = t('Indisponible', 'Unavailable');
  const values = (symbol: string) => {
    const quote = quotes.get(symbol);
    return quote ? [number.format(quote.close)+' XOF', signed.format(quote.change)+' XOF · '+signed.format(quote.changePercent)+' %',
      number.format(quote.volume), number.format(quote.availableLiquidity ?? quote.liquidity)]
      : Array<string>(4).fill(loading && !failed ? t('En attente', 'Pending') : unavailable);
  };
  const detail = (row: MarketEquity) => {
    const eligibility = checking ? t('Statut à vérifier', 'Status to be verified') : row.issuer?.status === 'suspended' ? t('Suspendu', 'Suspended')
      : quotes.get(row.symbol)?.tradable ? t('Actif', 'Active')
        : loading && !failed ? t('Statut en attente', 'Status pending') : t('Non activé ou indisponible', 'Inactive or unavailable');
    return row.issuer ? catalogueSegments[row.issuer.segment][lang]+' · '+eligibility : eligibility;
  };
  const profile = (symbol: string) => {
    const next = new URLSearchParams(selection);
    next.set('symbol', symbol);
    return simulationHref(companyPath, next);
  };
  return <section className="wallet-card market-catalogue sim-catalogue" aria-labelledby="simulation-catalogue" aria-busy={loading}>
    <h2 id="simulation-catalogue" tabIndex={-1}>{t('Catalogue du marché simulé', 'Simulated market catalogue')}</h2>
    {failed && <p role="status">{t('Le catalogue des sociétés est momentanément indisponible.', 'The issuer catalogue is temporarily unavailable.')}</p>}
    <div className="market-filter sim-market-filters">
      <label className="market-search">{t('Rechercher un nom ou un symbole', 'Search company name or ticker')}
        <input type="search" className="field-control" disabled={checking} value={query} onChange={e=>change('q',e.currentTarget.value)} />
      </label>
      <label>{t('Secteur', 'Sector')}<select className="field-control" disabled={checking} value={sector} onChange={e=>change('sector',e.currentTarget.value)}>
        <option value="">{t('Tous', 'All')}</option>
        {Object.entries(catalogueSectors).map(([key,label])=><option key={key} value={key}>{label[lang]}</option>)}
      </select></label>
      <label>{t('Trier par', 'Sort by')}<select className="field-control" disabled={checking} value={sort} onChange={e=>change('sort',e.currentTarget.value)}>
        <option value="">{t('Société (A–Z)', 'Company (A–Z)')}</option><option value="symbol">{t('Symbole', 'Ticker')}</option>
        <option value="price">{t('Cours décroissant', 'Highest price')}</option><option value="change">{t('Plus fortes hausses', 'Top gainers')}</option>
      </select></label>
      {scope && <button type="button" className="sim-favorites-filter" aria-pressed={favoritesOnly} onClick={()=>change('favorites',favoritesOnly?'':'1')}>
        {favoritesOnly?'★':'☆'} {t('Favoris','Favorites')}</button>}
      <label>{t('Compartiment', 'Segment')}<select className="field-control" disabled={checking} value={segment} onChange={e=>change('segment',e.currentTarget.value)}>
        <option value="">{t('Tous', 'All')}</option>
        {Object.entries(catalogueSegments).map(([key,label])=><option key={key} value={key}>{label[lang]}</option>)}
      </select></label>
    </div>
    <p role="status">{checking ? filtered.length + ' ' + t('titres · Référentiel du 09/12/2026 · Cotations en attente', 'instruments · Reference dated 09 Dec 2026 · Quotes pending')
      : loading ? t('Chargement du catalogue…', 'Loading catalogue…')
      : filtered.length === 0 && failed ? t('Catalogue indisponible', 'Catalogue unavailable')
        : filtered.length + ' ' + t('titres', 'instruments')}</p>
    {(loading || rows.length>0) && <ul className="sirax-market-list">{rows.map(row=>{
        const [price, variation, volume, liquidity] = values(row.symbol);
        const quote = quotes.get(row.symbol);
        const tradable = ordersEnabled && !checking && !failed && !loading && quote?.tradable && row.issuer?.status !== 'suspended';
        const starred = favorites.includes(row.symbol);
        return <li key={row.symbol} className="sirax-market-row">
          <div className="sirax-market-identity"><span className="sirax-market-symbol" aria-hidden="true">{row.symbol}</span>
            <div>{checking ? <strong>{row.name} · {row.symbol}</strong> : <a className="sirax-market-profile" href={profile(row.symbol)}>{row.name} · {row.symbol}</a>}
              <small>{detail(row)}</small></div></div>
          <div className="sirax-market-price"><strong>{price}</strong><small data-direction={quote && quote.changePercent !== 0 ? quote.changePercent>0?'up':'down':undefined}>{variation}</small></div>
          <div className="sirax-market-volume"><small>{t('Volume','Volume')}</small><strong>{volume}</strong><small>{t('Liquidité','Liquidity')} · {liquidity}</small></div>
          <div className="sirax-market-actions">{tradable && onOrder && <>{(['buy','sell'] as const).map(side =>
            <button key={side} type="button" className={'sirax-market-'+side} aria-haspopup="dialog"
              aria-label={(side==='buy' ? t('Acheter virtuellement','Buy virtually') : t('Vendre virtuellement','Sell virtually'))+' '+row.symbol}
              onClick={()=>onOrder({symbol:row.symbol,side,price:quote.close})}>{side==='buy'?t('Acheter','Buy'):t('Vendre','Sell')}</button>)}</>}
            {scope && !checking && <button type="button" className="sirax-market-star" aria-pressed={starred} aria-label={t('Favori','Favorite')+' '+row.symbol} onClick={()=>toggleFavorite(row.symbol)}>{starred?'★':'☆'}</button>}</div>
        </li>;
      })}{skeleton.map(index=><li key={index} className="sirax-market-row" aria-hidden="true">
        <span className="sim-skeleton" />
      </li>)}</ul>
    }
    {!loading && !rows.length && <p>{favoritesOnly ? t('Aucun favori correspondant.','No matching favorites.') : t('Aucun titre correspondant.','No matching instruments.')}</p>}
    <nav className="market-pagination" aria-label={t('Pagination des titres', 'Instrument pages')}>
      <button type="button" className="button outline" disabled={loading || current===1} onClick={()=>change('page',String(current-1))}>{t('Précédent', 'Previous')}</button>
      <span aria-live="polite">{loading ? '…' : current + ' / ' + pages}</span>
      <button type="button" className="button outline" disabled={loading || current===pages} onClick={()=>change('page',String(current+1))}>{t('Suivant', 'Next')}</button>
    </nav>
  </section>;
}
