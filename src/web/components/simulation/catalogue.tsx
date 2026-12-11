import { useState } from 'react';
import type { Locale } from '../../../content';
import { companyCatalogue } from '../../../config/marketCompanies';
import { catalogueSectors, catalogueSegments, filterMarketEquities, marketPageSize } from '../../../core/market';
import type { CatalogueIssuer, MarketEquity } from '../../../core/market';
import type { SimulationSnapshot } from '../../../../supabase/brvm-simulation/integration/store';

type Quotes = SimulationSnapshot['equities'];

export function SimulationCatalogue({ lang, issuers, equities, companyPath, failed }: {
  lang: Locale; issuers: readonly CatalogueIssuer[]; equities: Quotes; companyPath: string; failed: boolean;
}) {
  const t = (fr: string, en: string) => lang === 'fr' ? fr : en;
  const [query, setQuery] = useState('');
  const [sector, setSector] = useState('');
  const [segment, setSegment] = useState('');
  const [page, setPage] = useState(1);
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
  const profile = (symbol: string) => companyPath+'?symbol='+encodeURIComponent(symbol);
  return <section className="wallet-card market-catalogue sim-catalogue" aria-labelledby="simulation-catalogue">
    <h2 id="simulation-catalogue" tabIndex={-1}>{t('Catalogue du marché simulé', 'Simulated market catalogue')}</h2>
    {failed && <p role="status">{t('Le catalogue des sociétés est momentanément indisponible.', 'The issuer catalogue is temporarily unavailable.')}</p>}
    <div className="market-filter">
      <label className="market-search">{t('Rechercher un nom ou un symbole', 'Search company name or ticker')}
        <input type="search" className="field-control" value={query} onChange={e=>{setQuery(e.currentTarget.value);setPage(1);}} />
      </label>
      <label>{t('Secteur', 'Sector')}<select className="field-control" value={sector} onChange={e=>{setSector(e.currentTarget.value);setPage(1);}}>
        <option value="">{t('Tous', 'All')}</option>
        {Object.entries(catalogueSectors).map(([key,label])=><option key={key} value={key}>{label[lang]}</option>)}
      </select></label>
      <label>{t('Compartiment', 'Segment')}<select className="field-control" value={segment} onChange={e=>{setSegment(e.currentTarget.value);setPage(1);}}>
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
      <ul className="market-mobile-equities">{rows.map(row=><li key={row.symbol}>
        <details><summary><span><strong>{row.name}</strong><small>{row.symbol} · {detail(row)}</small></span><span>{values(row.symbol)[0]}</span></summary>
          <dl>{columns.slice(1).map((label,i)=><div key={label}><dt>{label}</dt><dd>{values(row.symbol)[i+1]}</dd></div>)}
            <div><dt>{t('Fiche', 'Profile')}</dt><dd><a href={profile(row.symbol)}>{t('Voir la fiche', 'View profile')} · {row.symbol}</a></dd></div>
          </dl>
        </details>
      </li>)}</ul>
    </>}
    <nav className="market-pagination" aria-label={t('Pagination des titres', 'Instrument pages')}>
      <button type="button" className="button outline" disabled={current===1} onClick={()=>setPage(current-1)}>{t('Précédent', 'Previous')}</button>
      <span aria-live="polite">{current} / {pages}</span>
      <button type="button" className="button outline" disabled={current===pages} onClick={()=>setPage(current+1)}>{t('Suivant', 'Next')}</button>
    </nav>
  </section>;
}
