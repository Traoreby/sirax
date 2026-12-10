export const locales = ['fr', 'en'] as const;
export type Locale = (typeof locales)[number];

export const slugs = {
  home: ['', ''],
  about: ['sirax', 'about'],
  history: ['sirax/histoire', 'about/history'],
  mission: ['sirax/mission', 'about/mission'],
  vision: ['sirax/vision', 'about/vision'],
  expertise: ['expertises', 'expertise'],
  brvm: ['expertises/brvm', 'expertise/brvm'],
  wealth: ['expertises/patrimoine', 'expertise/wealth'],
  projects: ['expertises/projets', 'expertise/projects'],
  advice: ['expertises/conseil-financier', 'expertise/financial-advice'],
  stable: ['stablecoins', 'stablecoins'],
  simulator: ['simulateur', 'simulator'],
  news: ['actualites', 'news'],
  articleBrvm: ['actualites/comprendre-la-brvm', 'news/understanding-the-brvm'],
  articleProject: ['actualites/preparer-un-projet', 'news/preparing-a-project'],
  contact: ['contact', 'contact'],
  consult: ['consultation', 'consultation'],
  faq: ['faq', 'faq'],
  legal: ['mentions-legales', 'legal-notice'],
  privacy: ['confidentialite', 'privacy'],
  terms: ['conditions-utilisation', 'terms-of-use'],
  cookies: ['politique-cookies', 'cookie-policy'],
  serviceTerms: ['conditions-service', 'service-terms'],
  login: ['connexion', 'sign-in'],
  register: ['inscription', 'sign-up'],
  wallet: ['portefeuille', 'portfolio'],
  market: ['portefeuille/marche', 'portfolio/market'],
  company: ['portefeuille/marche/societe', 'portfolio/market/company'],
  simulation: ['portefeuille/marche-simule', 'portfolio/simulated-market'],
  simulationCompany: ['portefeuille/marche-simule/societe', 'portfolio/simulated-market/company'],
  simulationAdmin: ['portefeuille/marche-simule/admin', 'portfolio/simulated-market/admin'],
  request: ['demande-de-transfert', 'transfer-request']
} as const;

export type PageKey = keyof typeof slugs;

export const retiredPublicPaths = [
  '/fr/transferts/', '/en/transfers/', '/fr/corridors-et-tarifs/', '/en/corridors-and-fees/',
  '/fr/actualites/preparer-un-transfert/', '/en/news/preparing-a-transfer/'
] as const;

export function url(lang: Locale, key: PageKey) {
  const slug = slugs[key][lang === 'fr' ? 0 : 1];
  return '/' + lang + '/' + (slug ? slug + '/' : '');
}

export const services = {
  brvm: {
    icon: 'chart',
    fr: ['Formation et conseil en investissement', 'Comprendre le marché boursier et acquérir les bases pour investir.', 'Explorez le fonctionnement de la Bourse régionale des valeurs mobilières, les principales catégories de titres et les critères à examiner avant une décision d’investissement.'],
    en: ['Investment education and advice', 'Understand the stock market and learn the basics of investing.', 'Explore how the regional stock exchange works, its main asset classes and the questions to ask before making an investment decision.']
  },
  wealth: {
    icon: 'layers',
    fr: ['Gestion d’actifs et de patrimoine', 'Structurer vos actifs et valoriser votre patrimoine en fonction de vos objectifs.', 'Clarifiez vos objectifs, votre horizon et votre tolérance au risque pour orienter vos décisions patrimoniales.'],
    en: ['Asset and wealth management', 'Structure your assets and build wealth around your goals.', 'Clarify your goals, time horizon and risk tolerance to guide your financial decisions.']
  },
  projects: {
    icon: 'target',
    fr: ['Structuration et financement de projets', 'Préparer votre projet et explorer les pistes de financement.', 'L’accompagnement en conseil financier vous aide à organiser votre dossier, à préciser les besoins du projet et à préparer vos échanges avec des financeurs potentiels.'],
    en: ['Project structuring and financing', 'Prepare your project and explore potential financing options.', 'Financial guidance helps you organize your proposal, define the project’s needs and prepare for discussions with prospective funders.']
  },
  advice: {
    icon: 'chat',
    fr: ['Conseil financier', 'Comparer les options et préparer vos décisions financières.', 'Une consultation permet de faire le point sur votre situation, de préciser vos objectifs et d’identifier les options adaptées à vos besoins.'],
    en: ['Financial advice', 'Compare your options and prepare for financial decisions.', 'A consultation helps you review your circumstances, clarify your goals and identify options suited to your needs.']
  },
  stable: {
    icon: 'coins',
    fr: ['Conseil et gestion des opérations de change', 'Découvrir les usages de l’échange et du transfert de stablecoins.', 'SIRAX vous aide à comprendre les opérations de change, leurs conditions et leurs risques. Les usages liés aux stablecoins sont à l’étude.'],
    en: ['Foreign exchange advice and management', 'Explore stablecoin exchange and transfer use cases.', 'SIRAX helps you understand foreign exchange transactions, their conditions and their risks. Stablecoin use cases are under review.']
  }
} as const;

export type ServiceKey = keyof typeof services;
export const serviceKeys = Object.keys(services) as ServiceKey[];

export type ArticlePublication =
  | { status: 'preview' }
  | { status: 'published'; date: string; body: Record<Locale, readonly string[]> };

type ArticleEntry = {
  image: string;
  category: 'education' | 'guides';
  fr: readonly [title: string, intro: string, excerpt: string];
  en: readonly [title: string, intro: string, excerpt: string];
  publication: ArticlePublication;
};

export const articles = {
  articleBrvm: {
    image: 'brvm.jpg', category: 'education',
    publication: { status: 'preview' },
    fr: ['Comprendre la BRVM', 'Les repères essentiels pour découvrir le marché financier régional.', 'La BRVM organise la négociation de titres sur le marché financier régional. Pour découvrir son fonctionnement, commencez par distinguer les actions et les obligations, puis cherchez comment s’établissent les prix et comment accéder aux informations des émetteurs.'],
    en: ['Understanding the BRVM', 'Key concepts for exploring the regional financial market.', 'The BRVM organizes securities trading in the regional financial market. Start by distinguishing equities from bonds, then explore how prices are formed and how to find issuer information.']
  },
  articleProject: {
    image: 'projet.jpg', category: 'guides',
    publication: { status: 'preview' },
    fr: ['Préparer un dossier de financement', 'Les éléments à réunir pour présenter un projet de manière structurée.', 'Décrivez le besoin, les personnes concernées, les hypothèses de coûts et les ressources déjà mobilisées. Un calendrier et un budget lisibles facilitent la discussion avec un financeur potentiel.'],
    en: ['Preparing a funding proposal', 'What to gather when presenting a structured project.', 'Describe the need, the people involved, cost assumptions and the resources already secured. A clear timeline and budget can help discussions with prospective funders.']
  }
} as const satisfies Record<string, ArticleEntry>;

export type ArticleKey = keyof typeof articles;
export const articleKeys = Object.keys(articles) as ArticleKey[];

export function publicationOf(key: ArticleKey): ArticlePublication {
  return articles[key].publication;
}

const institutionalText = {
  fr: 'SIRAX vous accompagne dans la formation à l’investissement et la gestion de votre patrimoine.',
  en: 'SIRAX supports you with investment education and wealth management.'
} as const;

export const copy = {
  fr: {
    brand: 'Votre portefeuille numérique', signature: 'La finance au bout des doigts.',
    brandMotto: 'La confiance au cœur de chaque ambition',
    home: 'Accueil', about: 'SIRAX', expertise: 'Services', simulator: 'Simulateur',
    news: 'Actualités', contact: 'Contact', consult: 'Consultation financière', faq: 'Questions fréquentes',
    legal: 'Mentions légales', privacy: 'Politique de confidentialité', terms: 'Conditions générales d’utilisation',
    vision: 'Notre vision', cookies: 'Politique relative aux cookies', serviceTerms: 'Conditions générales de service',
    login: 'Connexion', register: 'Créer un compte', request: 'Demander un transfert',
    wallet: 'Portefeuille virtuel',
    market: 'Marché BRVM',
    company: 'Fiche société',
    simulation: 'Marché simulé', simulationCompany: 'Fiche société simulée', simulationAdmin: 'Administration du simulateur',
    walletAction: 'Assimilez votre portefeuille numérique', discover: 'Découvrir les services', consultAction: 'Demander une consultation',
    learn: 'Découvrir', read: 'Lire l’article', allNews: 'Toutes les actualités', education: 'Pédagogie', guides: 'Conseils financiers',
    skip: 'Aller au contenu', navigation: 'Navigation principale', language: 'Langue', menu: 'Menu',
    heroLabel: 'Services financiers & gestion de patrimoine',
    heroTitle: ['Investissez,', 'gérez, transférez', 'en toute confiance.'],
    heroText: institutionalText.fr,
    serviceIntro: 'Nous mettons nos compétences au service de vos décisions stratégiques, de la structuration de vos projets et de la valorisation durable de votre patrimoine.',
    marketLabel: 'Marchés envisagés', west: 'Afrique de l’Ouest', asia: 'Asie',
    availability: 'La disponibilité des corridors sera publiée après validation par SIRAX.',
    newsIntro: 'Des repères pour mieux comprendre les marchés et préparer vos projets.',
    draft: 'Aperçu éditorial', datePending: 'Date de publication à confirmer',
    consultTitle: 'Parlons de votre projet.',
    consultText: 'Présentez vos objectifs et le type d’accompagnement financier que vous recherchez.',
    contactsTitle: 'Coordonnées', contactsPending: 'Téléphone et WhatsApp à venir.', footerNav: 'Explorer', footerUseful: 'Informations',
    history: 'Notre histoire', mission: 'Mission et vision', values: 'Nos valeurs', aboutLink: 'À propos',
    contactGeneral: 'Contact général', publications: 'Publications', whatsapp: 'WhatsApp', phone: 'Téléphone',
    send: 'Devise d’envoi', receive: 'Devise de réception', from: 'Pays de départ', to: 'Pays de destination',
    select: 'Sélectionner', amount: 'Montant à envoyer', amountSent: 'Montant envoyé', calculate: 'Calculer l’estimation', result: 'Votre estimation',
    resultInitial: 'Renseignez les détails du transfert pour obtenir une estimation.',
    unavailable: 'Estimation indisponible pour ce corridor', sameCountry: 'Sélectionnez deux pays différents.',
    indicative: 'Estimation indicative. SIRAX confirme les frais et les modalités après examen.',
    rate: 'Taux de change', fee: 'Frais', commission: 'Commission', received: 'Montant estimatif reçu', total: 'Total à régler',
    transferSteps: ['Renseignez les détails du transfert.', 'Connectez-vous ou créez un compte pour soumettre votre demande.', 'SIRAX examine la demande et confirme les frais et les modalités.'],
    noCorridors: 'Aucun corridor confirmé à afficher pour le moment.',
    name: 'Nom complet', email: 'Adresse e-mail', subject: 'Objet', message: 'Votre message', objectives: 'Vos objectifs', sendForm: 'Envoyer la demande',
    formPreview: 'Les formulaires seront transmis lorsque le service d’envoi aura été activé.',
    formChecked: 'Les champs sont valides. Le service d’envoi doit être activé pour transmettre votre demande.',
    formSent: 'Votre demande a été envoyée.',
    serviceError: 'Le service est momentanément indisponible. Réessayez dans quelques instants.',
    authPending: 'L’accès au compte sera disponible lorsque le service d’authentification sera activé.',
    draftSaved: 'Votre simulation est conservée dans cet onglet.', backSimulator: 'Revenir au simulateur',
    requestText: 'La soumission de cette demande nécessite un compte SIRAX.',
    authBack: 'Consulter la demande',
    aboutIntro: institutionalText.fr,
    historyText: 'SIRAX présentera son parcours ici après validation de ses informations institutionnelles.',
    missionText: 'Rendre les services financiers plus accessibles et accompagner les particuliers et les entreprises dans leurs projets, en Afrique.',
    missionFocus: 'Relier les besoins d’épargne, d’investissement et de gestion de patrimoine.',
    valuesText: 'Clarté de l’information, accompagnement et examen attentif des demandes.',
    legalText: 'Les informations relatives à l’éditeur et à l’hébergement seront publiées après validation par SIRAX.',
    privacyText: 'La politique de confidentialité sera publiée avant l’activation des services de collecte et d’envoi. Le simulateur conserve son brouillon dans le stockage de session du navigateur.',
    termsText: 'Les conditions générales d’utilisation seront publiées après validation par SIRAX.',
    risk: 'Les stablecoins comportent des risques liés notamment à l’émetteur, à la liquidité et aux réseaux utilisés.'
  },
  en: {
    brand: 'Your digital wallet', signature: 'Finance at your fingertips.',
    brandMotto: 'Trust at the heart of every ambition',
    home: 'Home', about: 'SIRAX', expertise: 'Services', simulator: 'Simulator',
    news: 'News', contact: 'Contact', consult: 'Financial consultation', faq: 'Frequently asked questions',
    legal: 'Legal notice', privacy: 'Privacy policy', terms: 'Terms of use',
    vision: 'Our vision', cookies: 'Cookie policy', serviceTerms: 'Terms of service',
    login: 'Sign in', register: 'Create an account', request: 'Request a transfer',
    wallet: 'Virtual portfolio',
    market: 'BRVM market',
    company: 'Company profile',
    simulation: 'Simulated market', simulationCompany: 'Simulated company', simulationAdmin: 'Simulation administration',
    walletAction: 'Get to know your digital wallet', discover: 'Explore the services', consultAction: 'Request a consultation',
    learn: 'Explore', read: 'Read article', allNews: 'All news', education: 'Education', guides: 'Financial guides',
    skip: 'Skip to content', navigation: 'Main navigation', language: 'Language', menu: 'Menu',
    heroLabel: 'Financial services & wealth management',
    heroTitle: ['Invest, manage', 'and transfer', 'with confidence.'],
    heroText: institutionalText.en,
    serviceIntro: 'We use our expertise to support your strategic decisions, structure your projects and build lasting value for your wealth.',
    marketLabel: 'Proposed markets', west: 'West Africa', asia: 'Asia',
    availability: 'Corridor availability will be published once confirmed by SIRAX.',
    newsIntro: 'Get to know the markets and prepare for your next project.',
    draft: 'Editorial preview', datePending: 'Publication date pending',
    consultTitle: 'Let’s talk about your project.',
    consultText: 'Tell us about your goals and the kind of financial guidance you are looking for.',
    contactsTitle: 'Contact details', contactsPending: 'Phone and WhatsApp details to come.', footerNav: 'Explore', footerUseful: 'Information',
    history: 'Our story', mission: 'Mission and vision', values: 'Our values', aboutLink: 'About us',
    contactGeneral: 'General inquiries', publications: 'Publications', whatsapp: 'WhatsApp', phone: 'Phone',
    send: 'Sending currency', receive: 'Receiving currency', from: 'Sending country', to: 'Destination country',
    select: 'Select', amount: 'Amount to send', amountSent: 'Amount sent', calculate: 'Calculate estimate', result: 'Your estimate',
    resultInitial: 'Enter the transfer details to get an estimate.',
    unavailable: 'An estimate is unavailable for this corridor', sameCountry: 'Select two different countries.',
    indicative: 'Indicative estimate. SIRAX confirms the fees and terms after reviewing your request.',
    rate: 'Exchange rate', fee: 'Fees', commission: 'Commission', received: 'Estimated amount received', total: 'Total payable',
    transferSteps: ['Enter the transfer details.', 'Sign in or create an account to submit your request.', 'SIRAX reviews the request and confirms the fees and terms.'],
    noCorridors: 'There are currently no confirmed corridors to display.',
    name: 'Full name', email: 'Email address', subject: 'Subject', message: 'Your message', objectives: 'Your goals', sendForm: 'Send request',
    formPreview: 'Form submissions will be available once the messaging service is enabled.',
    formChecked: 'The fields are valid. The messaging service must be enabled before your request can be sent.',
    formSent: 'Your request has been sent.',
    serviceError: 'The service is temporarily unavailable. Please try again shortly.',
    authPending: 'Account access will be available once authentication is enabled.',
    draftSaved: 'Your simulation is saved in this tab.', backSimulator: 'Back to the simulator',
    requestText: 'Submitting this request requires a SIRAX account.',
    authBack: 'View request',
    aboutIntro: institutionalText.en,
    historyText: 'SIRAX will share its history here once the company information has been approved.',
    missionText: 'Make financial services more accessible and support individuals and businesses with their projects in Africa.',
    missionFocus: 'Connect savings, investment and wealth management needs.',
    valuesText: 'Clear information, guidance and careful review of requests.',
    legalText: 'Publisher and hosting information will be provided after approval by SIRAX.',
    privacyText: 'The privacy policy will be published before data collection and submission become available. The simulator stores your draft in your browser’s session storage.',
    termsText: 'The terms of use will be published after approval by SIRAX.',
    risk: 'Stablecoins carry risks relating to issuers, liquidity and the networks used.'
  }
};
