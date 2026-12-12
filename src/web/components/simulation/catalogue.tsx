import { useEffect, useState } from 'react';
import type { Locale } from '../../../content';
import { companyCatalogue } from '../../../config/marketCompanies';
import { catalogueSectors, catalogueSegments, filterMarketEquities, marketPageSize } from '../../../core/market';
import type { CatalogueIssuer, MarketEquity } from '../../../core/market';
import type { SimulationSnapshot } from '../../../../supabase/brvm-simulation/integration/store';
import { simulationCatalogueSearch, simulationHref } from './navigation';

type Quotes = SimulationSnapshot['equities'];

export function SimulationCatalogue({ lang, issuers, equities, companyPath, failed, routeSearch }: {
  lang: Locale; issuers: readonly CatalogueIssuer[]; equities: Quotes; companyPath: string; failed: boolean; routeSearch: string;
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
  const quotes = new Map(equities.map(quote => [quote.symbol, quote]));
  const published = companyCatalogue(undefined, issuers);
  const known = new Set(published.map(issuer => issuer.symbol));
  const additional: MarketEquity[] = equities.filter(quote => !known.has(quote.symbol)).map(quote => ({
    symbol: quote.symbol, name: quote.name, quote: null, sector: null
  }));
  const filtered = filterMarketEquities([...published, ...additional].filter(row => !segment || row.issuer?.segment === segment),
    query, sector, '', '', lang);
  const pages = Math.max(1, Math.ceil(filtered.length / marketPageSize));
  const current = Math.min(page, pages);
  const rows = filtered.slice((current-1)*marketPageSize, current*marketPageSize);
  const number = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
  const signed = new Intl.NumberFormat(lang, { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
  const unavailable = t('Indisponible', 'Unavailable');
  const values = (symbol: string) => {
    const quote = quotes.get(symbol);
    return quote ? [number.format(quote.close)+' XOF', signed.format(quote.change)+' XOF · '+signed.format(quote.changePercent)+' %',
      number.format(quote.volume), number.format(quote.availableLiquidity ?? quote.liquidity)] : Array<string>(4).fill(unavailable);
  };
  const detail = (row: MarketEquity) => {
    const eligibility = row.issuer?.status === 'suspended' ? t('Suspendu', 'Suspended')
      : quotes.get(row.symbol)?.tradable ? t('Actif', 'Active') : t('Non activé ou indisponible', 'Inactive or unavailable');
    return row.issuer ? catalogueSegments[row.issuer.segment][lang]+' · '+eligibility : eligibility;
  };
  const columns = [t('Dernier cours simulé', 'Last simulated price'), t('Variation', 'Change'),
    t('Volume de séance', 'Session volume'), t('Liquidité du créneau', 'Slot liquidity')];
  const profile = (symbol: string) => {
    const next = new URLSearchParams(selection);
    next.set('symbol', symbol);
    return simulationHref(companyPath, next);
  };
  return <section className="wallet-card market-catalogue sim-catalogue" aria-labelledby="simulation-catalogue">
    <h2 id="simulation-catalogue" tabIndex={-1}>{t('Catalogue du marché simulé', 'Simulated market catalogue')}</h2>
    {failed && <p role="status">{t('Le catalogue des sociétés est momentanément indisponible.', 'The issuer catalogue is temporarily unavailable.')}</p>}
    <div className="market-filter">
      <label className="market-search">{t('Rechercher un nom ou un symbole', 'Search company name or ticker')}
        <input type="search" className="field-control" value={query} onChange={e=>change('q',e.currentTarget.value)} />
      </label>
      <label>{t('Secteur', 'Sector')}<select className="field-control" value={sector} onChange={e=>change('sector',e.currentTarget.value)}>
        <option value="">{t('Tous', 'All')}</option>
        {Object.entries(catalogueSectors).map(([key,label])=><option key={key} value={key}>{label[lang]}</option>)}
      </select></label>
      <label>{t('Compartiment', 'Segment')}<select className="field-control" value={segment} onChange={e=>change('segment',e.currentTarget.value)}>
        <option value="">{t('Tous', 'All')}</option>
        {Object.entries(catalogueSegments).map(([key,label])=><option key={key} value={key}>{label[lang]}</option>)}
      </select></label>
    </div>
    <p role="status">{filtered.length} {t('titres', 'instruments')}</p>
    {!!rows.length && <>
      <div className="market-table table-scroll" role="region" tabIndex={0} aria-labelledby="simulation-catalogue">
        <table className="sim-table"><thead><tr><th scope="col">{t('Société', 'Company')}</th>
          {columns.map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{rows.map(row=><tr key={row.symbol}>
            <th scope="row"><a href={profile(row.symbol)}>{row.name} · {row.symbol}</a><small>{detail(row)}</small></th>
            {values(row.symbol).map((value,i)=><td key={columns[i]}>{value}</td>)}
          </tr>)}</tbody></table>
      </div>
      <ul className="market-mobile-equities">{rows.map(row=>{
        const [price, variation, volume, liquidity] = values(row.symbol);
        return <li key={row.symbol} className="sim-mobile-company">
          <div className="sim-mobile-summary"><div><a href={profile(row.symbol)}>{row.name} · {row.symbol}</a>
            <small>{detail(row)}</small></div><div><strong>{price}</strong><small>{variation}</small></div></div>
          <details><summary>{t('Volume et liquidité', 'Volume and liquidity')}</summary><dl>
            <div><dt>{columns[2]}</dt><dd>{volume}</dd></div><div><dt>{columns[3]}</dt><dd>{liquidity}</dd></div>
          </dl></details>
        </li>;
      })}</ul>
    </>}
    <nav className="market-pagination" aria-label={t('Pagination des titres', 'Instrument pages')}>
      <button type="button" className="button outline" disabled={current===1} onClick={()=>change('page',String(current-1))}>{t('Précédent', 'Previous')}</button>
      <span aria-live="polite">{current} / {pages}</span>
      <button type="button" className="button outline" disabled={current===pages} onClick={()=>change('page',String(current+1))}>{t('Suivant', 'Next')}</button>
    </nav>
  </section>;
}
