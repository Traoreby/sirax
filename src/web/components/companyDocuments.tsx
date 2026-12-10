import { useEffect, useState } from 'react';
import { documentCategories, documentReference, emptyDocumentFilters, filterCompanyDocuments } from '../../core/companyDocuments';
import type { CompanyDocument, DocumentFilters } from '../../core/companyDocuments';
import { Field, Notice } from './fields';
import { Button, Icon } from './shared';
import type { LocaleProps } from './types';

const labels = {
  fr: {
    title: 'Documents officiels', total: 'Documents consultables', latest: 'Dernière publication intégrée',
    filters: 'Filtres documentaires', query: 'Rechercher un document', placeholder: 'Titre, mot-clé, année…', category: 'Catégorie',
    publicationYear: 'Année de publication', reference: 'Période de référence', type: 'Type de publication', all: 'Tout', reset: 'Réinitialiser les filtres',
    result: (count: string, plural: boolean) => `${count} ${plural ? 'documents trouvés' : 'document trouvé'}`, source: 'Source officielle', verified: 'Vérifié le',
    consult: 'Consulter', download: 'Télécharger depuis la source', newTab: 'nouvel onglet',
    external: 'Les fichiers restent sur les sites officiels. Si un PDF s’ouvre dans le navigateur, utilisez le bouton de téléchargement du lecteur.',
    archive: 'Voir les archives BRVM de la société', waiting: 'Chargement des documents officiels…',
    error: 'La bibliothèque n’a pas pu être chargée.', retry: 'Réessayer', empty: 'Aucun document officiel disponible pour cette société.',
    noCategory: 'Aucun document officiel disponible pour cette catégorie.', noResults: 'Aucun document ne correspond aux filtres sélectionnés.',
    unpublished: 'Non encore publié', unavailable: 'Fichier officiel inaccessible', undated: 'Date indisponible', filename: 'Nom du fichier original',
    languages: { fr: 'Français', en: 'Anglais' },
    categories: { annual: 'Rapports annuels', financial: 'États financiers', interim: 'Rapports périodiques', announcements: 'Avis et communiqués officiels',
      corporateActions: 'Dividendes et opérations sur titres', regulatory: 'Documents réglementaires et institutionnels' },
    types: { annualReport: 'Rapport annuel', statements: 'États financiers', activityReport: 'Rapport d’activités', pressRelease: 'Communiqué de presse',
      dividendNotice: 'Avis de dividende', splitNotice: 'Avis de fractionnement', regulatoryDecision: 'Décision réglementaire' },
    periods: { year: 'Exercice', q1: 'Premier trimestre', h1: 'Premier semestre', nineMonths: 'Neuf premiers mois', q3: 'Troisième trimestre', event: 'Opération' }
  },
  en: {
    title: 'Official documents', total: 'Available documents', latest: 'Latest publication in the catalogue',
    filters: 'Document filters', query: 'Search documents', placeholder: 'Title, keyword, year…', category: 'Category',
    publicationYear: 'Publication year', reference: 'Reporting period', type: 'Publication type', all: 'All', reset: 'Reset filters',
    result: (count: string, plural: boolean) => `${count} ${plural ? 'documents' : 'document'} found`, source: 'Official source', verified: 'Checked on',
    consult: 'View', download: 'Download from source', newTab: 'new tab',
    external: 'Files are hosted on the official sites. If a PDF opens in your browser, use the viewer’s download button.',
    archive: 'View the company’s BRVM archive', waiting: 'Loading official documents…',
    error: 'The document library could not be loaded.', retry: 'Try again', empty: 'No official documents are available for this company.',
    noCategory: 'No official documents are available in this category.', noResults: 'No documents match the selected filters.',
    unpublished: 'Not yet published', unavailable: 'Official file unavailable', undated: 'Date unavailable', filename: 'Original file name',
    languages: { fr: 'French', en: 'English' },
    categories: { annual: 'Annual reports', financial: 'Financial statements', interim: 'Periodic reports', announcements: 'Official notices and releases',
      corporateActions: 'Dividends and corporate actions', regulatory: 'Regulatory and institutional documents' },
    types: { annualReport: 'Annual report', statements: 'Financial statements', activityReport: 'Activity report', pressRelease: 'Press release',
      dividendNotice: 'Dividend notice', splitNotice: 'Share split notice', regulatoryDecision: 'Regulatory decision' },
    periods: { year: 'Fiscal year', q1: 'First quarter', h1: 'First half', nineMonths: 'First nine months', q3: 'Third quarter', event: 'Corporate action' }
  }
} as const;

type DocumentState = { status: 'loading' | 'error' } | { status: 'ready'; documents: readonly CompanyDocument[] };

export function CompanyDocuments({ lang, symbol, company, archive, loadArchive }: LocaleProps & { symbol: string; company: string; archive?: string; loadArchive?: (symbol: string) => Promise<string | undefined> }) {
  const m = labels[lang];
  const [state, setState] = useState<DocumentState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [archiveUrl, setArchiveUrl] = useState(archive);

  useEffect(() => {
    let active = true;
    Promise.all([import('../../config/companyDocuments'), loadArchive?.(symbol) ?? archive]).then(([{ companyDocuments }, link]) => {
      if (active) {
        setArchiveUrl(link);
        setState({ status: 'ready', documents: companyDocuments(symbol) });
      }
    }).catch(() => { if (active) setState({ status: 'error' }); });
    return () => { active = false; };
  }, [symbol, attempt, archive, loadArchive]);

  return <section className="wallet-card company-card documents-library" aria-labelledby="company-documents">
    <h2 id="company-documents" tabIndex={-1}>{m.title}</h2>
    <p className="documents-company">{company} · {symbol}</p>
    {state.status === 'loading' && <p role="status">{m.waiting}</p>}
    {state.status === 'error' && <div>
      <Notice tone="error">{m.error}</Notice>
      <Button kind="outline" icon={false} onClick={() => { setState({ status: 'loading' }); setAttempt(value => value + 1); }}>{m.retry}</Button>
    </div>}
    {state.status === 'ready' && (state.documents.length
      ? <DocumentCatalogue lang={lang} documents={state.documents} /> : <p>{m.empty}</p>)}
    {archiveUrl && <a className="market-company-link documents-archive" href={archiveUrl} target="_blank" rel="noopener noreferrer">{m.archive}</a>}
  </section>;
}

function DocumentDate({ lang, value }: LocaleProps & { value?: string }) {
  if (!value) return labels[lang].undated;
  return <time dateTime={value}>{new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))}</time>;
}

function DocumentCatalogue({ lang, documents }: LocaleProps & { documents: readonly CompanyDocument[] }) {
  const m = labels[lang];
  const [filters, setFilters] = useState(emptyDocumentFilters);
  const periodLabel = (document: CompanyDocument) => `${m.periods[document.period]} ${document.year}`;
  const matched = filterCompanyDocuments(documents, filters, document =>
    `${labels.fr.categories[document.category]} ${labels.en.categories[document.category]} ${labels.fr.types[document.type]} ${labels.en.types[document.type]} ${labels.fr.periods[document.period]} ${labels.en.periods[document.period]}`);
  const available = documents.filter(document => document.status === 'available');
  const publicationYears = [...new Set(documents.flatMap(document => document.publishedAt ? [document.publishedAt.slice(0, 4)] : []))].sort().reverse();
  const periods = [...new Map(documents.map(document => [documentReference(document), periodLabel(document)]))];
  const types = [...new Set(documents.map(document => document.type))];
  const number = new Intl.NumberFormat(lang);
  const hasFilters = Object.values(filters).some(Boolean);
  const emptyMessage = filters.category && !documents.some(document => document.category === filters.category) ? m.noCategory : m.noResults;

  function update<K extends keyof DocumentFilters>(key: K, value: DocumentFilters[K]) {
    setFilters(previous => ({ ...previous, [key]: value }));
  }

  return <>
    <dl className="documents-summary">
      <div><dt>{m.total}</dt><dd>{number.format(available.length)}</dd></div>
      <div><dt>{m.latest}</dt><dd><DocumentDate lang={lang} value={available[0]?.publishedAt} /></dd></div>
    </dl>
    <div className="documents-filters" role="group" aria-label={m.filters}>
      <Field label={m.query} control="input" input={{ id: 'documents-query', type: 'search', value: filters.query, placeholder: m.placeholder,
        onChange: event => update('query', event.currentTarget.value) }} full />
      <Field label={m.category} control="select" input={{ id: 'documents-category', value: filters.category, onChange: event => update('category', event.currentTarget.value as DocumentFilters['category']),
        children: <><option value="">{m.all}</option>{documentCategories.map(value => <option key={value} value={value}>{m.categories[value]}</option>)}</> }} />
      <Field label={m.publicationYear} control="select" input={{ id: 'documents-year', value: filters.publicationYear, onChange: event => update('publicationYear', event.currentTarget.value),
        children: <><option value="">{m.all}</option>{publicationYears.map(value => <option key={value}>{value}</option>)}</> }} />
      <Field label={m.reference} control="select" input={{ id: 'documents-reference', value: filters.reference, onChange: event => update('reference', event.currentTarget.value),
        children: <><option value="">{m.all}</option>{periods.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</> }} />
      <Field label={m.type} control="select" input={{ id: 'documents-type', value: filters.type, onChange: event => update('type', event.currentTarget.value as DocumentFilters['type']),
        children: <><option value="">{m.all}</option>{types.map(value => <option key={value} value={value}>{m.types[value]}</option>)}</> }} />
    </div>
    <div className="documents-results">
      <p role="status">{m.result(number.format(matched.length), matched.length !== 1)}</p>
      <Button kind="quiet" icon={false} disabled={!hasFilters} onClick={() => setFilters(emptyDocumentFilters)}>{m.reset}</Button>
    </div>
    {matched.length > 0 ? <>
      <p className="documents-external">{m.external}</p>
      <ul className="documents-list">{matched.map(document => <DocumentRow key={document.id} lang={lang} document={document} period={periodLabel(document)} />)}</ul>
    </> : <p className="documents-empty" role="status">{emptyMessage}</p>}
  </>;
}

function DocumentRow({ lang, document, period }: LocaleProps & { document: CompanyDocument; period: string }) {
  const m = labels[lang];
  const title = lang === 'en' ? document.englishTitle : document.officialTitle;
  const category = m.categories[document.category];
  const type = m.types[document.type];
  const available = document.status === 'available';
  const format = new Intl.NumberFormat(lang, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 2 });
  return <li className="document-row" data-document={document.id}>
    <span className="document-format" aria-hidden="true"><Icon name="book" />{document.format}</span>
    <div className="document-content">
      <p className="document-meta">{category}{type !== category && <> · {type}</>}</p>
      <h3>{title}</h3>
      {lang === 'en' && title !== document.officialTitle && <p className="document-meta" lang={document.language}>{document.officialTitle}</p>}
      <p className="document-meta">{period} · <DocumentDate lang={lang} value={document.publishedAt} /></p>
      <p className="document-meta">{m.source} · {document.publisher} · {document.format} / {m.languages[document.language]}
        {document.bytes !== undefined && <> · {format.format(document.bytes / 1_000_000)}</>}
      </p>
      <p className="document-meta">{m.verified} <DocumentDate lang={lang} value={document.verifiedAt} /></p>
      {!available && <p>{document.status === 'unpublished' ? m.unpublished : m.unavailable}</p>}
    </div>
    <div className="document-actions">
      {document.status !== 'unpublished' && <a className="market-company-link document-consult" href={document.sourceUrl} target="_blank" rel="noopener noreferrer"
        aria-label={`${m.consult} — ${title} (${m.newTab})`}>{m.consult} <Icon name="diagonal" /></a>}
      {available && document.fileUrl && <a className="market-company-link document-download" href={document.fileUrl} target="_blank" rel="noopener noreferrer"
        title={document.originalFilename ? `${m.filename} · ${document.originalFilename}` : undefined}
        aria-label={`${m.download} — ${title} (${m.newTab})`}>{m.download}</a>}
    </div>
  </li>;
}
