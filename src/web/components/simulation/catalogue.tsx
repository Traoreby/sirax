import { useEffect, useMemo, useState } from 'react';
import type { Locale } from '../../../content';
import { companyCatalogue } from '../../../config/marketCompanies';
import { catalogueSectors, catalogueSegments, filterMarketEquities, marketPageSize } from '../../../core/market';
import type { CatalogueIssuer, MarketEquity } from '../../../core/market';
import type { SimulationSnapshot } from '../../../../supabase/brvm-simulation/integration/store';
import { simulationCatalogueSearch, simulationHref } from './navigation';
import trainingCatalogue from '../../../../supabase/brvm-data-pilot/fixtures/catalogue-2026-12-09.json';

type Quotes = SimulationSnapshot['equities'];

// The reference contains public issuer facts only. Live eligibility and quotes come from the market API.
export const trainingDirectory = trainingCatalogue.records.map(({symbol, name, country, sector, segment, status, aliases}) => ({
  id: symbol, symbol, name, country, sector, segment, status, aliases: aliases ?? [],
  source: trainingCatalogue.source, observedOn: trainingCatalogue.observedOn
})) as CatalogueIssuer[];

export function SimulationCatalogue({ lang, issuers, equities, companyPath, failed, loading, routeSearch, checking = false }: {
  lang: Locale; issuers: readonly CatalogueIssuer[]; equities: Quotes; companyPath: string; failed: boolean; loading: boolean; routeSearch: string;
  checking?: boolean;
}) {
  const t = (fr: string, en: string) => lang === 'fr' ? fr : en;
  const [selection, setSelection] = useState(() => simulationCatalogueSearch(routeSearch));
  useEffect(() => setSelection(simulationCatalogueSearch(routeSearch)), [routeSearch]);
  const query = selection.get('q') ?? '';
  const sector = selection.get('sector') ?? '';
  const segment = selection.get('segment') ?? '';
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
  const filtered = useMemo(() => filterMarketEquities(catalogue.filter(row => !segment || row.issuer?.segment === segment),
    query, sector, '', '', lang), [catalogue, segment, query, sector, lang]);
  const pages = Math.max(1, Math.ceil(filtered.length / marketPageSize));
  const current = Math.min(page, pages);
  const rows = filtered.slice((current-1)*marketPageSize, current*marketPageSize);
  const reservedRows = query || sector || segment ? 1 : marketPageSize;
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
  const columns = [t('Dernier cours simulé', 'Last simulated price'), t('Variation', 'Change'),
    t('Volume de séance', 'Session volume'), t('Liquidité du créneau', 'Slot liquidity')];
  const profile = (symbol: string) => {
    const next = new URLSearchParams(selection);
    next.set('symbol', symbol);
    return simulationHref(companyPath, next);
  };
  return <section className="wallet-card market-catalogue sim-catalogue" aria-labelledby="simulation-catalogue" aria-busy={loading}>
    <h2 id="simulation-catalogue" tabIndex={-1}>{t('Catalogue du marché simulé', 'Simulated market catalogue')}</h2>
    {failed && <p role="status">{t('Le catalogue des sociétés est momentanément indisponible.', 'The issuer catalogue is temporarily unavailable.')}</p>}
    <div className="market-filter">
      <label className="market-search">{t('Rechercher un nom ou un symbole', 'Search company name or ticker')}
        <input type="search" className="field-control" disabled={checking} value={query} onChange={e=>change('q',e.currentTarget.value)} />
      </label>
      <label>{t('Secteur', 'Sector')}<select className="field-control" disabled={checking} value={sector} onChange={e=>change('sector',e.currentTarget.value)}>
        <option value="">{t('Tous', 'All')}</option>
        {Object.entries(catalogueSectors).map(([key,label])=><option key={key} value={key}>{label[lang]}</option>)}
      </select></label>
      <label>{t('Compartiment', 'Segment')}<select className="field-control" disabled={checking} value={segment} onChange={e=>change('segment',e.currentTarget.value)}>
        <option value="">{t('Tous', 'All')}</option>
        {Object.entries(catalogueSegments).map(([key,label])=><option key={key} value={key}>{label[lang]}</option>)}
      </select></label>
    </div>
    <p role="status">{checking ? filtered.length + ' ' + t('titres · Référentiel du 09/12/2026 · Cotations en attente', 'instruments · Reference dated 09 Dec 2026 · Quotes pending')
      : loading ? t('Chargement du catalogue…', 'Loading catalogue…')
      : filtered.length === 0 && failed ? t('Catalogue indisponible', 'Catalogue unavailable')
        : filtered.length + ' ' + t('titres', 'instruments')}</p>
    {(loading || rows.length>0) && <>
      <div className="market-table table-scroll" role="region" tabIndex={loading ? -1 : 0} aria-labelledby="simulation-catalogue">
        <table className="sim-table"><thead><tr><th scope="col">{t('Société', 'Company')}</th>
          {columns.map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{rows.map(row=><tr key={row.symbol}>
            <th scope="row">{checking ? <span>{row.name} · {row.symbol}</span> : <a href={profile(row.symbol)}>{row.name} · {row.symbol}</a>}<small>{detail(row)}</small></th>
            {values(row.symbol).map((value,i)=><td key={columns[i]}>{value}</td>)}
          </tr>)}{skeleton.map(index=><tr key={index} aria-hidden="true">
            <td><span className="sim-skeleton" /></td>{columns.map(label=><td key={label}><span className="sim-skeleton" /></td>)}
          </tr>)}</tbody></table>
      </div>
      <ul className="market-mobile-equities">{rows.map(row=>{
        const [price, variation, volume, liquidity] = values(row.symbol);
        return <li key={row.symbol} className="sim-mobile-company">
          <div className="sim-mobile-summary"><div>{checking ? <span>{row.name} · {row.symbol}</span> : <a href={profile(row.symbol)}>{row.name} · {row.symbol}</a>}
            <small>{detail(row)}</small></div><div><strong>{price}</strong><small>{variation}</small></div></div>
          <details><summary>{t('Volume et liquidité', 'Volume and liquidity')}</summary><dl>
            <div><dt>{columns[2]}</dt><dd>{volume}</dd></div><div><dt>{columns[3]}</dt><dd>{liquidity}</dd></div>
          </dl></details>
        </li>;
      })}{skeleton.map(index=><li key={index} className="sim-mobile-company" aria-hidden="true">
        <span className="sim-skeleton" />
      </li>)}</ul>
    </>}
    <nav className="market-pagination" aria-label={t('Pagination des titres', 'Instrument pages')}>
      <button type="button" className="button outline" disabled={loading || current===1} onClick={()=>change('page',String(current-1))}>{t('Précédent', 'Previous')}</button>
      <span aria-live="polite">{loading ? '…' : current + ' / ' + pages}</span>
      <button type="button" className="button outline" disabled={loading || current===pages} onClick={()=>change('page',String(current+1))}>{t('Suivant', 'Next')}</button>
    </nav>
  </section>;
}
