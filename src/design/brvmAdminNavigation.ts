export const sections = [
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

export const pages = sections.flatMap(([, , , items]) => [...items]);
export type Page = (typeof pages)[number][0];
