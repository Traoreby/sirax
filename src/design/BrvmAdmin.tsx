import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

const sections = [
  ['pilotage', 'Pilotage', 'Overview', [
    ['dashboard', 'Tableau de bord', 'Dashboard', 'Suivez la qualité des données et les tâches à traiter.', 'Track data quality and outstanding work.']
  ]],
  ['market', 'Marché BRVM', 'BRVM market', [
    ['companies', 'Sociétés', 'Companies', 'Gérez le référentiel des sociétés cotées.', 'Manage the listed-company register.'],
    ['quotes', 'Informations boursières', 'Market data', 'Contrôlez les cotations, les séries et les opérations sur titres.', 'Review quotes, time series and corporate actions.'],
    ['financials', 'Informations financières', 'Financial information', 'Comparez les périodes, unités et sources de chaque résultat.', 'Compare reporting periods, units and sources.'],
    ['documents', 'Documents officiels', 'Official documents', 'Classez et vérifiez les références aux publications originales.', 'Organise and verify references to original publications.'],
    ['profiles', 'Présentation des sociétés', 'Company profiles', 'Préparez les présentations et leur traduction.', 'Prepare company profiles and their translations.']
  ]],
  ['workflow', 'Collecte et validation', 'Collection and review', [
    ['sources', 'Sources de données', 'Data sources', 'Suivez les autorisations de collecte, de stockage et de diffusion.', 'Track collection, storage and distribution rights.'],
    ['runs', 'Collectes automatiques', 'Automated collection', 'Suivez les exécutions et les anomalies par source.', 'Monitor collection runs and issues by source.'],
    ['review', 'Données à valider', 'Review queue', 'Comparez la révision proposée à la version publiée et examinez sa source.', 'Compare the proposed revision with the published version and review its source.'],
    ['publications', 'Publications', 'Publications', 'Prévisualisez les révisions approuvées et suivez leur diffusion.', 'Preview approved revisions and track their release.']
  ]],
  ['control', 'Contrôle et configuration', 'Control and settings', [
    ['audit', 'Historique et traçabilité', 'Audit trail', 'Retrouvez les décisions, les acteurs et les révisions concernées.', 'Find decisions, actors and the affected revisions.'],
    ['roles', 'Administrateurs et permissions', 'Administrators and permissions', 'Consultez les droits associés à chaque rôle.', 'Review the permissions associated with each role.'],
    ['settings', 'Paramètres', 'Settings', 'Consultez les règles proposées pour le pilote.', 'Review the proposed rules for the pilot.']
  ]]
] as const;

const pages = sections.flatMap(([, , , items]) => [...items]);
type Page = (typeof pages)[number][0];
type Status = 'pending' | 'approved' | 'published' | 'rejected';
type Tone = Status | 'info';
type Row = { title: string; detail: string; status: string; tone?: Tone; url?: string };
type TablePage = Exclude<Page, 'dashboard' | 'review'>;

const fr = document.documentElement.lang === 'fr';
const t = (french: string, english: string) => fr ? french : english;
const source = 'https://sonatel.sn/decouvrez-le-rapport-annuel-2025-du-groupe-sonatel/';
const report = t('Rapport annuel Sonatel 2025', 'Sonatel 2025 annual report');
const example = t('Exemple de parcours', 'Example workflow');
const statusText: Record<Status, string> = {
  pending: t('À valider', 'Pending review'),
  approved: t('Approuvée', 'Approved'),
  published: t('Publiée', 'Published'),
  rejected: t('Refusée', 'Rejected')
};
const roleRows: Row[] = [
  { title: t('Super administrateur', 'Super administrator'), detail: t('Accès, sources, configuration et audit', 'Access, sources, configuration and audit'), status: t('Gouvernance', 'Governance') },
  { title: t('Administrateur BRVM', 'BRVM administrator'), detail: t('Référentiel, collectes et publication selon habilitation', 'Register, collection and publication as granted'), status: t('Gestion', 'Management') },
  { title: t('Éditeur', 'Editor'), detail: t('Préparation et prévisualisation', 'Preparation and preview'), status: t('Édition', 'Editing') },
  { title: t('Validateur', 'Reviewer'), detail: t('Approbation, refus ou demande de correction', 'Approval, rejection or request for correction'), status: t('Validation', 'Review') }
];

function activePage(): Page {
  return pages.find(([id]) => '#' + id === location.hash)?.[0] ?? 'dashboard';
}

function tables(status: Status, events: Status[]): Record<TablePage, Row[]> {
  return {
    companies: [{ title: 'Sonatel', detail: t('SNTS · Sénégal · Télécommunications', 'SNTS · Senegal · Telecommunications'), status: t('Pilote', 'Pilot') }],
    quotes: [],
    financials: [
      { title: t('Résultats annuels', 'Annual results'), detail: '2023 · 2024 · 2025', status: t('À rapprocher', 'Reconciliation pending') },
      { title: t('Résultats intermédiaires', 'Interim results'), detail: t('T1 · S1 · 9 mois 2026', 'Q1 · H1 · 9 months 2026'), status: t('À rapprocher', 'Reconciliation pending') }
    ],
    documents: [{ title: report, detail: 'SNTS · 2025 · PDF', status: t('Référence officielle', 'Official reference'), url: source }],
    profiles: [{ title: 'Sonatel', detail: t('Identité, historique, implantation et activités', 'Identity, history, operations and markets'), status: 'FR / EN' }],
    sources: [
      { title: 'BRVM', detail: t('Historique et flux de cotations', 'Historical quotes and market feed'), status: t('Droits à confirmer', 'Rights to confirm'), tone: 'pending' },
      { title: 'Groupe Sonatel', detail: t('Publications financières et institutionnelles', 'Financial and corporate publications'), status: t('Liens externes', 'External links'), url: source }
    ],
    runs: [],
    publications: status === 'approved' || status === 'published' ? [{ title: report, detail: example, status: statusText[status], tone: status }] : [],
    audit: events.map((event, index) => ({ title: report, detail: `${example} · ${events.length - index}`, status: statusText[event], tone: event })),
    roles: roleRows,
    settings: [
      { title: t('Langues de l’interface', 'Interface languages'), detail: t('Français et anglais', 'French and English'), status: 'FR / EN' },
      { title: t('Publication des cotations', 'Quote publication'), detail: t('Approbation humaine pendant le pilote', 'Human approval during the pilot'), status: t('Manuelle', 'Manual') },
      { title: t('Documents PDF', 'PDF documents'), detail: t('Consultation auprès de la source officielle', 'Open at the official source'), status: t('Liens externes', 'External links') }
    ]
  };
}

function Badge({ value, tone = 'info' }: { value: string; tone?: Tone }) {
  return <span className={`admin-badge admin-badge--${tone}`}>{value}</span>;
}

function Dashboard({ status }: { status: Status }) {
  const metrics = [
    ['01', t('Société pilote', 'Pilot company'), 'Sonatel (SNTS)', 'companies'],
    ['14', t('Références documentaires', 'Document references'), t('Référencées dans SIRAX', 'Listed in SIRAX'), 'documents'],
    [status === 'pending' ? '01' : '00', t('Révisions à examiner', 'Revisions to review'), example, 'review']
  ];
  return <>
    <section className="admin-feature">
      <div><span className="admin-feature-label">SNTS · XOF</span>
        <h2>{t('Pilote Sonatel', 'Sonatel pilot')}</h2>
        <p>{t('Examinez une référence officielle et suivez son parcours jusqu’à la publication.', 'Review an official reference and follow its workflow through publication.')}</p>
        <a className="admin-gold" href="#review">{t('Ouvrir la file de validation', 'Open review queue')} <span aria-hidden="true">→</span></a>
      </div>
      <div className="admin-feature-art" aria-hidden="true">SNTS</div>
    </section>
    <div className="admin-metrics">
      {metrics.map(([value, title, detail, destination]) => <a className="admin-card admin-metric" href={`#${destination}`} key={title}>
        <span>{title} <span aria-hidden="true">↗</span></span><strong>{value}</strong><small>{detail}</small>
      </a>)}
    </div>
    <section className="admin-card admin-panel">
      <h2>{t('État des données du pilote', 'Pilot data readiness')}</h2>
      <dl className="admin-readiness">
        <div><dt>{t('Cotations', 'Quotes')}</dt><dd><Badge value={t('Source autorisée à confirmer', 'Authorised source to confirm')} tone="pending" /></dd></div>
        <div><dt>{t('Informations financières', 'Financial information')}</dt><dd>{t('Rapprochement des sources à réaliser', 'Source reconciliation pending')}</dd></div>
        <div><dt>{t('Documents officiels', 'Official documents')}</dt><dd>{t('Références externes disponibles', 'External references available')}</dd></div>
      </dl>
    </section>
  </>;
}

const emptyMessages: Partial<Record<TablePage, string>> = {
  quotes: t('Aucune cotation autorisée disponible.', 'No authorised quotes available.'),
  runs: t('Aucune collecte programmée dans cette maquette.', 'No collection runs scheduled in this prototype.'),
  publications: t('Aucune révision publiée dans ce scénario.', 'No revisions published in this scenario.'),
  audit: t('Les décisions prises dans cette maquette apparaîtront ici.', 'Decisions made in this prototype will appear here.')
};

function Listing({ rows, page, preview }: { rows: Row[]; page: TablePage; preview?: () => void }) {
  const [query, setQuery] = useState('');
  const searchKey = (value: string) => value.normalize('NFD').replace(/\p{Mark}/gu, '').toLowerCase();
  const visible = rows.filter(row => searchKey([row.title, row.detail, row.status].join(' ')).includes(searchKey(query.trim())));
  return <section className="admin-card admin-panel">
    {preview && <button className="admin-button" onClick={preview}>{t('Prévisualiser la révision', 'Preview revision')}</button>}
    {rows.length > 0 && <label className="admin-search">
      {t('Rechercher dans cette rubrique', 'Search this section')}
      <input type="search" value={query} onChange={event => setQuery(event.target.value)} />
    </label>}
    {visible.length ? <div className="admin-table-scroll" role="region" aria-label={t('Résultats', 'Results')} tabIndex={0}>
      <table className="admin-table">
        <thead><tr><th scope="col">{t('Élément', 'Item')}</th><th scope="col">{t('Détail', 'Details')}</th><th scope="col">{t('État', 'Status')}</th></tr></thead>
        <tbody>{visible.map((row, index) => <tr key={`${row.title}-${index}`}>
          <th scope="row">{row.url ? <a href={row.url} target="_blank" rel="noreferrer">{row.title} ↗</a> : row.title}</th>
          <td>{row.detail}</td><td><Badge value={row.status} tone={row.tone} /></td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="admin-empty" role="status">{rows.length ? t('Aucun résultat pour cette recherche.', 'No results for this search.') : emptyMessages[page]}</p>}
  </section>;
}

function Review({ status, change }: { status: Status; change: (next: Status) => void }) {
  return <section className="admin-card admin-panel">
    <div className="admin-card-title"><div><p className="admin-kicker">SNTS · {t('Documents officiels', 'Official documents')}</p><h2>{report}</h2></div>
      <span role="status"><Badge value={statusText[status]} tone={status} /></span></div>
    <dl className="admin-comparison">
      <div><dt>{t('Version diffusée dans ce scénario', 'Released version in this scenario')}</dt>
        <dd>{status === 'published' ? report : t('Aucune révision publiée', 'No published revision')}</dd></div>
      <div><dt>{t('Révision proposée', 'Proposed revision')}</dt>
        <dd>{t('Rapport annuel · Exercice 2025 · Référence externe', 'Annual report · FY 2025 · External reference')}</dd>
        <dd><a href={source} target="_blank" rel="noreferrer">{t('Vérifier la source Sonatel', 'Check the Sonatel source')} ↗</a></dd></div>
    </dl>
    {status === 'pending' && <div className="admin-actions">
      <button className="admin-button" onClick={() => change('approved')}>{t('Approuver la révision', 'Approve revision')}</button>
      <button className="admin-button admin-quiet" onClick={() => change('rejected')}>{t('Refuser la révision', 'Reject revision')}</button>
    </div>}
    {(status === 'approved' || status === 'published') && <a className="admin-button" href="#publications">{t('Voir dans Publications', 'Open Publications')} →</a>}
    {status === 'rejected' && <p>{t('Cette révision ne peut pas être publiée.', 'This revision cannot be published.')}</p>}
  </section>;
}

function Admin() {
  const [page, setPage] = useState(activePage);
  const [menuOpen, setMenuOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [status, setStatus] = useState<Status>('pending');
  const [events, setEvents] = useState<Status[]>([]);
  const active = pages.find(([id]) => id === page)!;

  useEffect(() => {
    function navigate() {
      setPage(activePage());
      setMenuOpen(false);
      setPreviewOpen(false);
      requestAnimationFrame(() => {
        document.getElementById('admin-title')?.focus({ preventScroll: true });
        window.scrollTo(0, 0);
      });
    }
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);

  function change(next: Status) {
    setStatus(next);
    setEvents(previous => [next, ...previous]);
    setPreviewOpen(false);
  }

  return <div className="admin-shell">
    <aside className="admin-sidebar">
      <div className="admin-sidebar-top">
        <a className="admin-brand" href="#dashboard" aria-label={t('SIRAX, tableau de bord', 'SIRAX dashboard')}><img src="/logo.png" alt="" width="40" height="40" /><strong>SIRAX</strong></a>
        <button className="admin-menu" type="button" aria-controls="admin-navigation" aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}>{t('Menu', 'Menu')}</button>
      </div>
      <nav id="admin-navigation" className={menuOpen ? 'admin-nav admin-nav--open' : 'admin-nav'} aria-label={t('Administration BRVM', 'BRVM administration')}>
        {sections.map(([id, titleFr, titleEn, items]) => <div className="admin-nav-group" key={id}>
          <p className="admin-nav-title" id={`admin-group-${id}`}>{t(titleFr, titleEn)}</p>
          <ul className="admin-nav-items" aria-labelledby={`admin-group-${id}`} role="list">
            {items.map(([key, labelFr, labelEn]) => <li key={key}><a href={`#${key}`}
              onClick={() => setMenuOpen(false)} aria-current={page === key ? 'page' : undefined}>{t(labelFr, labelEn)}</a></li>)}
          </ul>
        </div>)}
      </nav>
    </aside>
    <main className="admin-main">
      <div className="admin-topbar"><span>{t('Administration BRVM', 'BRVM administration')}</span>
        <a lang={fr ? 'en' : 'fr'} href={`${fr ? '/en/' : '/fr/'}#${page}`}>{fr ? 'English' : 'Français'}</a></div>
      <header className="admin-heading">
        <Badge value={t('Maquette locale · Phase 2', 'Local prototype · Phase 2')} />
        <h1 id="admin-title" tabIndex={-1}>{t(active[1], active[2])}</h1>
        <p>{t(active[3], active[4])}</p>
      </header>
      {page === 'dashboard' ? <Dashboard status={status} /> :
        page === 'review' ? <Review status={status} change={change} /> :
          <Listing key={page} page={page} rows={tables(status, events)[page]}
            preview={page === 'publications' && status === 'approved' ? () => setPreviewOpen(!previewOpen) : undefined} />}
      {previewOpen && page === 'publications' && status === 'approved' && <section className="admin-card admin-panel admin-preview">
        <p className="admin-kicker">{t('Prévisualisation · Documents officiels', 'Preview · Official documents')}</p>
        <h2>{report}</h2><p>SNTS · 2025 · PDF</p>
        <div className="admin-actions"><button className="admin-button" onClick={() => change('published')}>{t('Publier dans la maquette', 'Publish in prototype')}</button>
          <button className="admin-button admin-quiet" onClick={() => setPreviewOpen(false)}>{t('Fermer', 'Close')}</button></div>
      </section>}
      <footer className="admin-footer">{t('Les actions de démonstration sont réinitialisées au rechargement.', 'Demo actions reset when the page reloads.')}</footer>
    </main>
  </div>;
}

createRoot(document.getElementById('root')!).render(<Admin />);
