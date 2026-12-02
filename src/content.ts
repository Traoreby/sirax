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
  transfers: ['transferts', 'transfers'],
  corridors: ['corridors-et-tarifs', 'corridors-and-fees'],
  simulator: ['simulateur', 'simulator'],
  news: ['actualites', 'news'],
  articleBrvm: ['actualites/comprendre-la-brvm', 'news/understanding-the-brvm'],
  articleProject: ['actualites/preparer-un-projet', 'news/preparing-a-project'],
  articleTransfer: ['actualites/preparer-un-transfert', 'news/preparing-a-transfer'],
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
  request: ['demande-de-transfert', 'transfer-request']
} as const;

export type PageKey = keyof typeof slugs;

export function url(lang: Locale, key: PageKey) {
  const slug = slugs[key][lang === 'fr' ? 0 : 1];
  return '/' + lang + '/' + (slug ? slug + '/' : '');
}

export const services = {
  brvm: {
    icon: 'chart',
    fr: ['Formation et conseil BRVM', 'Comprendre le marché régional et acquérir les bases pour investir.', 'Explorez le fonctionnement de la Bourse régionale des valeurs mobilières, les principales catégories de titres et les critères à examiner avant une décision d’investissement.'],
    en: ['BRVM training and guidance', 'Understand the regional market and build your investing foundations.', 'Explore how the regional stock exchange works, its main asset classes and the questions to ask before making an investment decision.']
  },
  wealth: {
    icon: 'layers',
    fr: ['Gestion d’actifs et patrimoine', 'Structurer votre patrimoine en fonction de vos objectifs.', 'Clarifiez vos objectifs, votre horizon et votre tolérance au risque pour orienter vos décisions patrimoniales.'],
    en: ['Asset and wealth planning', 'Structure your assets around your goals.', 'Clarify your goals, time horizon and risk tolerance to guide your financial decisions.']
  },
  projects: {
    icon: 'target',
    fr: ['Structuration et financement', 'Préparer votre projet et explorer les pistes de financement.', 'Organisez votre dossier, précisez les besoins du projet et identifiez les éléments attendus par des financeurs potentiels.'],
    en: ['Project structuring and funding', 'Prepare your project and explore potential funding options.', 'Organize your proposal, define the project’s needs and identify what prospective funders may expect.']
  },
  advice: {
    icon: 'chat',
    fr: ['Conseil financier', 'Éclairer les décisions financières des particuliers et des entreprises.', 'Une consultation permet de présenter votre situation et de préciser la nature de l’accompagnement recherché.'],
    en: ['Financial advice', 'Make informed financial decisions as an individual or business.', 'A consultation provides an opportunity to describe your situation and clarify the support you are seeking.']
  },
  stable: {
    icon: 'coins',
    fr: ['Solutions stablecoins', 'Découvrir les usages de l’échange et du transfert de stablecoins.', 'SIRAX étudie des usages d’échange et de transfert de stablecoins. Leur disponibilité dépend des conditions opérationnelles, des contrôles applicables et du cadre réglementaire.'],
    en: ['Stablecoin solutions', 'Explore stablecoin exchange and transfer use cases.', 'SIRAX is exploring stablecoin exchange and transfer use cases. Availability depends on operational requirements, applicable checks and regulatory conditions.']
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
  },
  articleTransfer: {
    image: 'transfert.jpg', category: 'education',
    publication: { status: 'preview' },
    fr: ['Préparer un transfert international', 'Les informations à vérifier avant de soumettre une demande.', 'Vérifiez le pays et la devise de destination. Lorsque les conditions sont disponibles, examinez le montant reçu, le taux de change et le coût total avant de prendre une décision.'],
    en: ['Preparing an international transfer', 'What to check before submitting a request.', 'Confirm the destination country and currency. When terms are available, review the received amount, exchange rate and total cost before deciding.']
  }
} as const satisfies Record<string, ArticleEntry>;

export type ArticleKey = keyof typeof articles;
export const articleKeys = Object.keys(articles) as ArticleKey[];

export function publicationOf(key: ArticleKey): ArticlePublication {
  return articles[key].publication;
}

export const copy = {
  fr: {
    brand: 'Votre portefeuille numérique', signature: 'La finance au bout des doigts.',
    home: 'Accueil', about: 'SIRAX', expertise: 'Nos expertises', international: 'Solutions internationales',
    transfers: 'Transferts internationaux', corridors: 'Corridors et tarifs', simulator: 'Simulateur',
    news: 'Actualités', contact: 'Contact', consult: 'Consultation financière', faq: 'Questions fréquentes',
    legal: 'Mentions légales', privacy: 'Politique de confidentialité', terms: 'Conditions générales d’utilisation',
    vision: 'Notre vision', cookies: 'Politique relative aux cookies', serviceTerms: 'Conditions générales de service',
    login: 'Connexion', register: 'Créer un compte', request: 'Demander un transfert',
    simulate: 'Simuler un transfert', discover: 'Découvrir nos expertises', consultAction: 'Demander une consultation',
    learn: 'Découvrir', read: 'Lire l’article', allNews: 'Toutes les actualités', education: 'Pédagogie', guides: 'Conseils financiers',
    skip: 'Aller au contenu', navigation: 'Navigation principale', language: 'Langue', menu: 'Menu',
    heroLabel: 'Services financiers & transferts internationaux',
    heroText: 'SIRAX développe des solutions pour vos projets financiers, de l’investissement aux transferts internationaux.',
    serviceIntro: 'Des expertises pour préparer vos décisions, structurer vos projets et découvrir la finance numérique.',
    transferTitle: 'Vos projets au-delà des frontières.',
    transferText: 'Préparez votre transfert, consultez l’estimation disponible et soumettez une demande pour examen par l’équipe SIRAX.',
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
    aboutIntro: 'SIRAX développe une offre de services financiers, de transferts internationaux et de finance numérique.',
    historyText: 'SIRAX présentera son parcours ici après validation de ses informations institutionnelles.',
    missionText: 'Rendre les services financiers plus accessibles et accompagner les particuliers et les entreprises dans leurs projets, en Afrique de l’Ouest et à l’international.',
    valuesText: 'Clarté de l’information, accompagnement et examen attentif des demandes.',
    legalText: 'Les informations relatives à l’éditeur et à l’hébergement seront publiées après validation par SIRAX.',
    privacyText: 'La politique de confidentialité sera publiée avant l’activation des services de collecte et d’envoi. Le simulateur conserve son brouillon dans le stockage de session du navigateur.',
    termsText: 'Les conditions générales d’utilisation seront publiées après validation par SIRAX.',
    risk: 'Les stablecoins comportent des risques liés notamment à l’émetteur, à la liquidité et aux réseaux utilisés.',
    faqEntries: [
      ['Faut-il un compte pour simuler un transfert ?', 'La simulation est accessible librement. Un compte est requis pour soumettre une demande.'],
      ['Quels corridors sont disponibles ?', 'Consultez la page Corridors et tarifs pour retrouver les informations validées.'],
      ['Comment sont confirmés les frais ?', 'L’équipe SIRAX examine la demande et communique les conditions définitives.']
    ]
  },
  en: {
    brand: 'Your digital wallet', signature: 'Finance at your fingertips.',
    home: 'Home', about: 'SIRAX', expertise: 'Our expertise', international: 'International solutions',
    transfers: 'International transfers', corridors: 'Corridors and fees', simulator: 'Simulator',
    news: 'News', contact: 'Contact', consult: 'Financial consultation', faq: 'Frequently asked questions',
    legal: 'Legal notice', privacy: 'Privacy policy', terms: 'Terms of use',
    vision: 'Our vision', cookies: 'Cookie policy', serviceTerms: 'Terms of service',
    login: 'Sign in', register: 'Create an account', request: 'Request a transfer',
    simulate: 'Simulate a transfer', discover: 'Explore our expertise', consultAction: 'Request a consultation',
    learn: 'Explore', read: 'Read article', allNews: 'All news', education: 'Education', guides: 'Financial guides',
    skip: 'Skip to content', navigation: 'Main navigation', language: 'Language', menu: 'Menu',
    heroLabel: 'Financial services & international transfers',
    heroText: 'SIRAX is developing solutions for your financial goals, from investing to international transfers.',
    serviceIntro: 'Expertise to guide your decisions, structure your projects and explore digital finance.',
    transferTitle: 'Take your plans across borders.',
    transferText: 'Prepare your transfer, review the available estimate and submit a request for the SIRAX team to review.',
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
    aboutIntro: 'SIRAX is developing financial services, international transfers and digital finance solutions.',
    historyText: 'SIRAX will share its history here once the company information has been approved.',
    missionText: 'Make financial services more accessible and support individuals and businesses in West Africa and internationally.',
    valuesText: 'Clear information, guidance and careful review of requests.',
    legalText: 'Publisher and hosting information will be provided after approval by SIRAX.',
    privacyText: 'The privacy policy will be published before data collection and submission become available. The simulator stores your draft in your browser’s session storage.',
    termsText: 'The terms of use will be published after approval by SIRAX.',
    risk: 'Stablecoins carry risks relating to issuers, liquidity and the networks used.',
    faqEntries: [
      ['Do I need an account to simulate a transfer?', 'The simulator is available to everyone. An account is required to submit a request.'],
      ['Which corridors are available?', 'Visit Corridors and fees for confirmed information.'],
      ['How are fees confirmed?', 'The SIRAX team reviews the request and provides the final terms.']
    ]
  }
};
