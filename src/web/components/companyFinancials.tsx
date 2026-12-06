import { useEffect, useState } from 'react';
import { financialMetrics } from '../../core/companyFinancials';
import type { CompanyFinancialData, FinancialSource, FinancialYear } from '../../core/companyFinancials';
import { Button } from './shared';
import type { LocaleProps } from './types';

const labels = {
  fr: {
    title: 'Informations financières', summary: 'Synthèse financière', annual: 'Évolution des résultats annuels',
    interim: 'Résultats intermédiaires', dividends: 'Historique des dividendes', balance: 'Bilan et trésorerie', ratios: 'Ratios financiers',
    assetGroup: 'Actif', liabilityGroup: 'Passif et capitaux propres', cashGroup: 'Trésorerie',
    revenue: 'Chiffre d’affaires', netIncome: 'Résultat net consolidé', operatingIncome: 'Résultat d’exploitation', beforeTax: 'Résultat avant impôt',
    ebitdaal: 'EBITDA après loyers (EBITDAAL)', capex: 'Investissements (CAPEX)', netMargin: 'Marge nette', operatingMargin: 'Marge opérationnelle',
    eps: 'Bénéfice net par action (BPA de base)', equity: 'Capitaux propres consolidés',
    assets: 'Total de l’actif', fixedAssets: 'Immobilisations corporelles', nonCurrentAssets: 'Actifs non courants', currentAssets: 'Actifs courants',
    debt: 'Dette financière brute', shortDebt: 'Dette financière à court terme', longDebt: 'Dette financière à long terme',
    cash: 'Disponibilités et quasi-disponibilités', netDebt: 'Endettement net hors loyers', operatingCashFlow: 'Flux de trésorerie opérationnels',
    roe: 'Rentabilité des capitaux propres (ROE)', roa: 'Rentabilité des actifs (ROA)', gearing: 'Ratio d’endettement', liquidity: 'Ratio de liquidité générale',
    q1: 'Premier trimestre', h1: 'Premier semestre', nineMonths: 'Neuf premiers mois', q3: 'Troisième trimestre isolé',
    gross: 'Brut / action', net: 'Net / action', ex: 'Détachement', payment: 'Mise en paiement', status: 'Statut',
    announced: 'Annoncé', approved: 'Approuvé', paymentNotice: 'Avis de mise en paiement', paid: 'Paiement confirmé',
    unit: 'milliards XOF', perShare: 'XOF/action', metric: 'Indicateur', year: 'Exercice', period: 'Période', method: 'Méthode',
    source: 'Source officielle', statements: 'Comptes consolidés', release: 'Communiqué financier', grossSource: 'Source du brut',
    published: 'Publié le', asOf: 'Clôture au', unavailable: 'Indisponible',
    historical: 'BPA et dividendes historiques sur la base par action en vigueur avant le fractionnement d’octobre 2026.',
    beforeTaxNote: 'Résultat avant impôt = résultat net consolidé + impôt sur les sociétés, à partir des montants publiés.',
    debtNote: 'Dette brute = passifs financiers courants + non courants, hors dettes locatives. Endettement net = dette brute − disponibilités et quasi-disponibilités.',
    interimNote: 'Le rapport de septembre couvre neuf mois cumulés. Le résultat isolé du troisième trimestre est indisponible dans les données intégrées.',
    dividendNote: 'Un avis de mise en paiement indique une date officielle. Il ne confirme pas le crédit effectif d’un compte individuel. Rendement du dividende indisponible.',
    marginNetMethod: 'Résultat net consolidé ÷ chiffre d’affaires', marginOperatingMethod: 'Résultat d’exploitation ÷ chiffre d’affaires',
    roeMethod: 'Résultat net consolidé ÷ capitaux propres moyens (début et fin d’exercice)',
    roaMethod: 'Résultat net consolidé ÷ actif total moyen (début et fin d’exercice)',
    gearingMethod: 'Dette financière brute hors loyers ÷ capitaux propres de clôture', liquidityMethod: 'Actifs courants ÷ passifs courants',
    epsMethod: 'BPA de base attribuable aux propriétaires de la maison mère, tel que publié',
    openingSource: 'Soldes d’ouverture', loading: 'Chargement des informations financières…',
    missing: 'Aucune donnée financière vérifiée disponible pour cette société.', error: 'Les informations financières n’ont pas pu être chargées.', retry: 'Réessayer',
    noTrend: 'Historique annuel insuffisant pour tracer une courbe.'
  },
  en: {
    title: 'Financial information', summary: 'Financial summary', annual: 'Annual results over time',
    interim: 'Interim results', dividends: 'Dividend history', balance: 'Balance sheet and cash flow', ratios: 'Financial ratios',
    assetGroup: 'Assets', liabilityGroup: 'Liabilities and equity', cashGroup: 'Cash and cash flow',
    revenue: 'Revenue', netIncome: 'Consolidated net income', operatingIncome: 'Operating profit', beforeTax: 'Profit before tax',
    ebitdaal: 'EBITDA after leases (EBITDAAL)', capex: 'Capital expenditure (CAPEX)', netMargin: 'Net margin', operatingMargin: 'Operating margin',
    eps: 'Basic earnings per share (EPS)', equity: 'Consolidated equity',
    assets: 'Total assets', fixedAssets: 'Property, plant and equipment', nonCurrentAssets: 'Non-current assets', currentAssets: 'Current assets',
    debt: 'Gross financial debt', shortDebt: 'Short-term financial debt', longDebt: 'Long-term financial debt',
    cash: 'Cash and cash equivalents', netDebt: 'Net debt excluding leases', operatingCashFlow: 'Operating cash flow',
    roe: 'Return on equity (ROE)', roa: 'Return on assets (ROA)', gearing: 'Debt-to-equity ratio', liquidity: 'Current ratio',
    q1: 'First quarter', h1: 'First half', nineMonths: 'First nine months', q3: 'Third quarter alone',
    gross: 'Gross / share', net: 'Net / share', ex: 'Ex-dividend date', payment: 'Payment date', status: 'Status',
    announced: 'Announced', approved: 'Approved', paymentNotice: 'Payment notice', paid: 'Payment confirmed',
    unit: 'billion XOF', perShare: 'XOF/share', metric: 'Metric', year: 'Fiscal year', period: 'Period', method: 'Method',
    source: 'Official source', statements: 'Consolidated statements', release: 'Financial release', grossSource: 'Gross amount source',
    published: 'Published on', asOf: 'Period ended', unavailable: 'Unavailable',
    historical: 'Historical EPS and dividends use the per-share basis that applied before the October 2026 share split.',
    beforeTaxNote: 'Profit before tax equals consolidated net income plus income tax expense, using the published amounts.',
    debtNote: 'Gross debt equals current plus non-current financial liabilities, excluding leases. Net debt equals gross debt less cash and cash equivalents.',
    interimNote: 'The September report covers nine months year to date. Standalone third-quarter results are unavailable in the integrated data.',
    dividendNote: 'A payment notice gives the official payment date. It does not confirm credit to an individual account. Dividend yield is unavailable.',
    marginNetMethod: 'Consolidated net income ÷ revenue', marginOperatingMethod: 'Operating profit ÷ revenue',
    roeMethod: 'Consolidated net income ÷ average opening and closing equity',
    roaMethod: 'Consolidated net income ÷ average opening and closing total assets',
    gearingMethod: 'Gross financial debt excluding leases ÷ closing equity', liquidityMethod: 'Current assets ÷ current liabilities',
    epsMethod: 'Reported basic EPS attributable to owners of the parent company',
    openingSource: 'Opening balances', loading: 'Loading financial information…',
    missing: 'No verified financial data is available for this company.', error: 'Financial information could not be loaded.', retry: 'Try again',
    noTrend: 'There are too few annual results to plot a trend.'
  }
} as const;

type DatasetState = { status: 'loading' | 'error' } | { status: 'ready'; data?: CompanyFinancialData };

export function CompanyFinancials({ lang, symbol }: LocaleProps & { symbol: string }) {
  const m = labels[lang];
  const [state, setState] = useState<DatasetState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    import('../../config/companyFinancials').then(({ companyFinancialData }) => {
      if (active) setState({ status: 'ready', data: companyFinancialData(symbol) });
    }).catch(() => { if (active) setState({ status: 'error' }); });
    return () => { active = false; };
  }, [symbol, attempt]);

  return <section className="wallet-card company-card company-financial-view" aria-labelledby="company-financials">
    <h2 id="company-financials" tabIndex={-1}>{m.title}</h2>
    {state.status === 'loading' && <p role="status">{m.loading}</p>}
    {state.status === 'error' && <div role="alert"><p>{m.error}</p><Button kind="outline" icon={false} onClick={() => {
      setState({ status: 'loading' });
      setAttempt(value => value + 1);
    }}>{m.retry}</Button></div>}
    {state.status === 'ready' && (state.data ? <FinancialReport lang={lang} data={state.data} /> : <p>{m.missing}</p>)}
  </section>;
}

function FinancialDate({ lang, date }: LocaleProps & { date?: string }) {
  if (!date) return labels[lang].unavailable;
  const format = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeZone: 'UTC' });
  return <time dateTime={date}>{format.format(new Date(`${date}T00:00:00Z`))}</time>;
}

function SourceLink({ lang, source, children }: LocaleProps & { source: FinancialSource; children: string }) {
  return <span className="finance-source"><a className="market-company-link" href={source.url}>{children}</a>
    {source.publishedAt && <> · {labels[lang].published} <FinancialDate lang={lang} date={source.publishedAt} /></>}
  </span>;
}

const incomeRows = ['revenue', 'operatingIncome', 'beforeTax', 'netIncome', 'ebitdaal', 'capex', 'netMargin', 'operatingMargin', 'eps'] as const;
const balanceGroups = [
  ['assetGroup', ['assets', 'fixedAssets', 'nonCurrentAssets', 'currentAssets']],
  ['liabilityGroup', ['equity', 'debt', 'shortDebt', 'longDebt']],
  ['cashGroup', ['cash', 'netDebt', 'operatingCashFlow']]
] as const;
const ratioRows = [
  ['roe', 'roeMethod'], ['roa', 'roaMethod'], ['netMargin', 'marginNetMethod'], ['operatingMargin', 'marginOperatingMethod'],
  ['gearing', 'gearingMethod'], ['liquidity', 'liquidityMethod'], ['eps', 'epsMethod']
] as const;

function FinancialReport({ lang, data }: LocaleProps & { data: CompanyFinancialData }) {
  const m = labels[lang];
  const years = [...data.annual].sort((a, b) => a.year - b.year);
  const results = years.map((year, index) => ({ ...year, ...financialMetrics(year, years[index - 1] ?? data.openingBalance) }));
  const latest = results.at(-1);
  const number = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const multiple = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
  const percent = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 1 });
  const annualSources = new Map(years.map(year => [year.source.url, year.source]));
  const releases = new Map(years.flatMap(year => year.release ? [[year.release.url, year.release] as const] : []));

  function money(value?: number) { return value === undefined ? m.unavailable : number.format(value / 1000); }
  function perShare(value?: number) { return value === undefined ? m.unavailable : `${number.format(value)} ${m.perShare}`; }
  function display(metric: string, value?: number) {
    if (value === undefined) return m.unavailable;
    if (metric === 'eps') return perShare(value);
    if (metric === 'liquidity') return `${multiple.format(value)}×`;
    if (['netMargin', 'operatingMargin', 'roe', 'roa', 'gearing'].includes(metric)) return percent.format(value);
    return money(value);
  }

  return <div className="finance-report">
    {latest && <>
      <div className="finance-block">
        <h3>{m.summary} · {latest.year}</h3>
        <p className="finance-meta">{m.asOf} <FinancialDate lang={lang} date={latest.periodEnd} /> · {m.unit}</p>
        <dl className="finance-summary">
          {(['revenue', 'netIncome', 'operatingIncome', 'beforeTax', 'ebitdaal', 'netMargin', 'operatingMargin', 'eps', 'equity'] as const).map(metric => <div key={metric}>
            <dt>{m[metric]}</dt><dd>{display(metric, latest[metric])}</dd>
          </div>)}
        </dl>
        <p className="finance-meta">{m.beforeTaxNote}</p>
        <div className="finance-sources"><SourceLink lang={lang} source={latest.source}>{m.statements}</SourceLink>
          {latest.release && <SourceLink lang={lang} source={latest.release}>{m.release}</SourceLink>}
        </div>
      </div>
      <div className="finance-block">
        <h3 id="finance-annual">{m.annual}</h3><p className="finance-meta">{m.unit} · {m.perShare}</p>
        <div className="finance-table-wrap" tabIndex={0} role="region" aria-labelledby="finance-annual">
          <table className="sonatel-annual-table" aria-labelledby="finance-annual">
            <thead><tr><th scope="col">{m.year}</th>{years.map(year => <th scope="col" key={year.year}>{year.year}</th>)}</tr></thead>
            <tbody>{incomeRows.map(metric => <tr key={metric}><th scope="row">{m[metric]}</th>
              {results.map(year => <td key={year.year}>{metric === 'eps' && year.eps !== undefined ? number.format(year.eps) : display(metric, year[metric])}</td>)}
            </tr>)}</tbody>
          </table>
        </div>
        {data.historicalShareBasis && <p className="finance-meta">{m.historical}</p>}
        <div className="finance-sources">{Array.from(annualSources.values(), source => <SourceLink key={source.url} lang={lang} source={source}>
          {`${m.statements} (${years.filter(year => year.source.url === source.url).map(year => year.year).join(' / ')})`}
        </SourceLink>)}
          {Array.from(releases.values(), source => <SourceLink key={source.url} lang={lang} source={source}>
            {`${m.release} (${years.filter(year => year.release?.url === source.url).map(year => year.year).join(' / ')})`}
          </SourceLink>)}
        </div>
        <div className="finance-trends">
          <FinancialTrend lang={lang} years={years} metric="revenue" />
          <FinancialTrend lang={lang} years={years} metric="netIncome" />
        </div>
      </div>
    </>}
    <div className="finance-block">
      <h3 id="finance-interim">{m.interim}</h3>
      {data.interim.length === 0 ? <p>{m.unavailable}</p> : <>
        <p className="finance-meta">{m.unit}</p>
        <div className="finance-table-wrap" tabIndex={0} role="region" aria-labelledby="finance-interim">
          <table className="finance-interim-table" aria-labelledby="finance-interim">
            <thead><tr><th scope="col">{m.period}</th><th scope="col">{m.revenue}</th><th scope="col">{m.netIncome}</th><th scope="col">{m.ebitdaal}</th><th scope="col">{m.source}</th></tr></thead>
            <tbody>{data.interim.map(period => <tr key={`${period.kind}-${period.periodEnd}`}>
              <th scope="row">{m[period.kind]}<span><FinancialDate lang={lang} date={period.periodStart} /> – <FinancialDate lang={lang} date={period.periodEnd} /></span></th>
              <td>{money(period.revenue)}</td><td>{money(period.netIncome)}</td><td>{money(period.ebitdaal)}</td>
              <td><SourceLink lang={lang} source={period.source}>{m.source}</SourceLink></td>
            </tr>)}</tbody>
          </table>
        </div>
        {data.interim.some(period => period.kind === 'nineMonths') && !data.interim.some(period => period.kind === 'q3') && <p className="finance-meta">{m.interimNote}</p>}
      </>}
    </div>
    <div className="finance-block">
      <h3 id="finance-dividends">{m.dividends}</h3>
      {data.dividends.length === 0 ? <p>{m.unavailable}</p> : <>
        <p className="finance-meta">{m.perShare}{data.historicalShareBasis && <> · {m.historical}</>}</p>
        <div className="finance-table-wrap" tabIndex={0} role="region" aria-labelledby="finance-dividends">
          <table className="finance-dividend-table" aria-labelledby="finance-dividends">
            <thead><tr><th scope="col">{m.year}</th><th scope="col">{m.gross}</th><th scope="col">{m.net}</th><th scope="col">{m.ex}</th><th scope="col">{m.payment}</th><th scope="col">{m.status}</th></tr></thead>
            <tbody>{[...data.dividends].sort((a, b) => b.year - a.year).map(dividend => <tr key={dividend.year}>
              <th scope="row">{dividend.year}</th>
              <td>{dividend.gross === undefined ? m.unavailable : number.format(dividend.gross)}
                {dividend.grossSource && <span><a className="market-company-link" href={dividend.grossSource.url}>{m.grossSource}</a></span>}</td>
              <td><strong>{dividend.net === undefined ? m.unavailable : number.format(dividend.net)}</strong></td>
              <td><FinancialDate lang={lang} date={dividend.exDate} /></td><td><FinancialDate lang={lang} date={dividend.paymentDate} /></td>
              <td><SourceLink lang={lang} source={dividend.source}>{m[dividend.status]}</SourceLink></td>
            </tr>)}</tbody>
          </table>
        </div>
        <p className="finance-meta">{m.dividendNote}</p>
      </>}
    </div>
    {latest && <>
      <div className="finance-block">
        <h3 id="finance-balance">{m.balance}</h3><p className="finance-meta">{m.unit}</p>
        <div className="finance-table-wrap" tabIndex={0} role="region" aria-labelledby="finance-balance">
          <table className="finance-balance-table" aria-labelledby="finance-balance">
            <thead><tr><th scope="col">{m.metric}</th>{years.map(year => <th scope="col" key={year.year}><FinancialDate lang={lang} date={year.periodEnd} /></th>)}</tr></thead>
            {balanceGroups.map(([group, metrics]) => <tbody key={group}>
              <tr className="finance-balance-group"><th scope="rowgroup" colSpan={years.length + 1}>{m[group]}</th></tr>
              {metrics.map(metric => <tr key={metric}><th scope="row">{m[metric]}</th>
                {results.map(year => <td key={year.year}>{money(year[metric])}</td>)}
              </tr>)}
            </tbody>)}
          </table>
        </div>
        <p className="finance-meta">{m.debtNote}</p>
        <div className="finance-sources">{Array.from(annualSources.values(), source => <SourceLink key={source.url} lang={lang} source={source}>
          {`${m.statements} (${years.filter(year => year.source.url === source.url).map(year => year.year).join(' / ')})`}
        </SourceLink>)}</div>
      </div>
      <div className="finance-block">
        <h3 id="finance-ratios">{m.ratios} · {latest.year}</h3>
        <div className="finance-table-wrap" tabIndex={0} role="region" aria-labelledby="finance-ratios">
          <table className="finance-ratio-table" aria-labelledby="finance-ratios">
            <thead><tr><th scope="col">{m.metric}</th><th scope="col">{latest.year}</th><th scope="col">{m.method}</th></tr></thead>
            <tbody>{ratioRows.filter(([metric]) => latest[metric] !== undefined).map(([metric, method]) => <tr key={metric}>
              <th scope="row">{m[metric]}</th><td>{display(metric, latest[metric])}</td><td>{m[method]}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="finance-sources"><SourceLink lang={lang} source={latest.source}>{m.statements}</SourceLink>
          {years.length === 1 && data.openingBalance && <SourceLink lang={lang} source={data.openingBalance.source}>{m.openingSource}</SourceLink>}
        </div>
      </div>
    </>}
    {!latest && <p>{m.annual} · {m.unavailable}</p>}
  </div>;
}

function FinancialTrend({ lang, years, metric }: LocaleProps & { years: readonly FinancialYear[]; metric: 'revenue' | 'netIncome' }) {
  const m = labels[lang];
  const values = years.map(year => year[metric]);
  if (values.length < 2 || !values.every(value => value !== undefined)) return <p>{m.noTrend}</p>;
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const range = max - min || 1;
  const format = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const y = (value: number) => 122 - (value - min) * 97 / range;
  const points = values.map((value, index) => ({ x: 75 + index * 228 / (values.length - 1), y: y(value) }));

  return <figure className="finance-trend">
    <figcaption>{m[metric]} · {m.unit}</figcaption>
    <svg viewBox="0 0 330 150" role="img" aria-label={years.map((year, index) => `${year.year} · ${format.format(values[index] / 1000)} ${m.unit}`).join(', ')}>
      {[min, min + range / 2, max].map((tick, index) => <g key={index}>
        <line x1="60" x2="314" y1={y(tick)} y2={y(tick)} className="finance-chart-grid" />
        <text x="55" y={y(tick) + 4} textAnchor="end">{format.format(tick / 1000)}</text>
      </g>)}
      <polyline points={points.map(point => `${point.x},${point.y}`).join(' ')} className="finance-chart-line" />
      {points.map((point, index) => <g key={years[index].year}>
        <circle cx={point.x} cy={point.y} r="3.5" />
        <text x={point.x} y="143" textAnchor="middle">{years[index].year}</text>
      </g>)}
    </svg>
  </figure>;
}
