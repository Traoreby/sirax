import type { Locale, ServiceKey } from '../content';

type ServiceDetail = {
  needs: readonly string[];
  support: readonly string[];
  outcome: string;
  scope?: string;
};

export const serviceDetails: Record<Locale, Record<ServiceKey, ServiceDetail>> = {
  fr: {
    brvm: {
      needs: ['Découvrir le vocabulaire des actions et des obligations.', 'Apprendre à lire les informations d’un émetteur avant de prendre une décision.'],
      support: ['Situer les acteurs du marché et les étapes d’un ordre.', 'Examiner des exemples pédagogiques de titres et les questions à poser à un intermédiaire.'],
      outcome: 'Des repères pour poursuivre vos recherches et préparer la discussion avec un intermédiaire.',
      scope: 'La formation porte sur la compréhension du marché et des risques. La valeur des placements peut varier.'
    },
    wealth: {
      needs: ['Préparer un projet à court ou à long terme.', 'Faire le point sur un patrimoine et les besoins de liquidité.'],
      support: ['Recenser les actifs, engagements, objectifs et horizons.', 'Identifier les arbitrages à discuter entre disponibilité, diversification et tolérance au risque.'],
      outcome: 'Une vue structurée des priorités patrimoniales et des sujets à approfondir.',
      scope: 'Le périmètre de l’accompagnement et les modalités d’une éventuelle intervention sont précisés lors de la consultation.'
    },
    projects: {
      needs: ['Passer d’une idée à un dossier exploitable.', 'Préparer une discussion avec des financeurs potentiels.'],
      support: ['Structurer les hypothèses, le calendrier et les besoins de financement.', 'Identifier les pièces utiles et les points à clarifier avant de présenter le dossier.'],
      outcome: 'Un dossier plus lisible et des besoins de financement mieux documentés.',
      scope: 'La décision de financement relève du financeur et de ses propres critères.'
    },
    advice: {
      needs: ['Comparer des options avant une décision financière.', 'Comprendre les conséquences d’un changement de budget ou de trésorerie.'],
      support: ['Préciser vos objectifs, vos contraintes et vos échéances.', 'Mettre en regard les options et leurs principaux compromis.'],
      outcome: 'Des repères pour prendre une décision et définir vos prochaines étapes.'
    },
    stable: {
      needs: ['Comprendre le rôle des stablecoins dans un échange ou un transfert.', 'Identifier les informations à vérifier avant d’envisager une opération.'],
      support: ['Distinguer l’actif, le réseau, les frais et les conditions de réception.', 'Déterminer les vérifications nécessaires en fonction de l’usage envisagé.'],
      outcome: 'Une lecture claire des paramètres et risques à examiner avant toute demande.',
      scope: 'Les actifs, réseaux, pays et opérations disponibles restent à confirmer par SIRAX. Une demande d’information permet de décrire le besoin envisagé.'
    }
  },
  en: {
    brvm: {
      needs: ['Learn the terminology of shares and bonds.', 'Understand what issuer information to review before a decision.'],
      support: ['Identify market participants and the steps involved in an order.', 'Work through educational examples and questions to ask an intermediary.'],
      outcome: 'A starting point for further research and a discussion with an intermediary.',
      scope: 'Training focuses on understanding the market and its risks. Investment values can fluctuate.'
    },
    wealth: {
      needs: ['Plan for a short- or long-term goal.', 'Review existing assets and liquidity needs.'],
      support: ['Document assets, commitments, goals and time horizons.', 'Identify trade-offs to discuss around access to funds, diversification and risk tolerance.'],
      outcome: 'A structured view of wealth priorities and topics to explore further.',
      scope: 'The consultation defines the scope of support and the terms of any further engagement.'
    },
    projects: {
      needs: ['Turn an idea into a clear proposal.', 'Prepare for a discussion with potential funders.'],
      support: ['Organize assumptions, milestones and funding requirements.', 'Identify supporting documents and questions to resolve before presenting the proposal.'],
      outcome: 'A clearer proposal with better-documented funding needs.',
      scope: 'Funding decisions are made by prospective funders under their own criteria.'
    },
    advice: {
      needs: ['Compare options before making a financial decision.', 'Understand the impact of a change in budget or cash flow.'],
      support: ['Define your goals, constraints and deadlines.', 'Review the options and their main trade-offs.'],
      outcome: 'A clearer basis for making a decision and identifying your next steps.'
    },
    stable: {
      needs: ['Understand the role of stablecoins in an exchange or transfer.', 'Identify what to check before considering an operation.'],
      support: ['Distinguish the asset, network, fees and receiving conditions.', 'Identify checks relevant to the intended use.'],
      outcome: 'A clear view of the parameters and risks to consider before making a request.',
      scope: 'SIRAX has yet to confirm the assets, networks, countries and operations it will support. An inquiry can describe your intended use.'
    }
  }
};

export const secondaryCopy = {
  fr: {
    serviceAbout: 'En quoi consiste le service', needs: 'Les besoins auxquels il répond', support: 'L’accompagnement envisagé',
    outcome: 'Ce que la démarche vous apporte', scope: 'Périmètre et conditions', stableAction: 'Se renseigner sur les opérations de change',
    otherServices: 'Tous les services', next: 'À découvrir également', backAbout: 'Revenir à la présentation de SIRAX',
    historyHeading: 'Les étapes visibles du projet', historyCurrent: 'La vitrine publique présente SIRAX et ses services de formation, de conseil et de gestion du patrimoine.',
    historyPending: 'Les dates de création, le parcours de l’équipe et les jalons institutionnels restent à confirmer avant publication.',
    missionTitle: 'Notre mission', missionPracticeTitle: 'La mission en pratique',
    missionPractice: 'Mettre à disposition des repères pour comprendre les options financières, préparer un projet et identifier les informations à vérifier avant une demande.',
    visionPracticeTitle: 'Une perspective de développement',
    visionPractice: 'Faire évoluer les services selon les besoins observés et les conditions validées dans chaque marché.',
    topics: 'Rubriques', editorialIntro: 'Retrouvez les contenus pédagogiques et les conseils en préparation.',
    previewNote: 'Cet extrait présente le sujet de la publication. Le texte complet et la date de publication restent à valider.',
    viewPreview: 'Lire l’aperçu', previous: 'Publication précédente', nextArticle: 'Publication suivante',
    faqIntro: 'Retrouvez les réponses sur le compte SIRAX, les services et les moyens de contact.',
    faqAccount: 'Compte SIRAX', faqServices: 'Services et contact',
    faqSignIn: 'Comment accéder à mon compte ?', faqSignInText: 'Utilisez votre adresse e-mail pour vous connecter ou créer un compte.',
    faqData: 'Données et documents', faqSupport: 'Comment présenter un besoin de conseil ?',
    faqSupportText: 'Présentez votre situation et vos objectifs dans le formulaire de consultation.',
    faqPrivacy: 'Où trouver les informations sur mes données ?',
    faqPrivacyText: 'Consultez la page consacrée à la confidentialité pour connaître les informations en cours de validation.',
    faqStable: 'Que couvre le conseil sur les opérations de change ?',
    faqStableText: 'Les usages sont en cours d’étude. Les actifs, réseaux et opérations disponibles seront précisés après validation.',
    legalBadge: 'Document provisoire', legalIntro: 'Structure de travail présentée pour validation. Le contenu définitif sera publié après approbation par SIRAX.',
    legalTopics: 'Rubriques à valider', legalLinks: 'Documents associés',
    legalOutline: {
      legal: ['Identité et coordonnées de l’éditeur', 'Responsable de la publication et hébergement', 'Informations institutionnelles applicables'],
      privacy: ['Responsable et canaux de contact', 'Données, finalités et destinataires', 'Durées de conservation et exercice des droits'],
      cookies: ['Inventaire des cookies et des autres stockages', 'Finalités, prestataires et durées', 'Préférences et moyens de contrôle'],
      terms: ['Périmètre d’utilisation du site', 'Conditions d’accès, contenu et liens', 'Contact et évolution des conditions'],
      serviceTerms: ['Identification des services et conditions d’accès', 'Tarifs, confirmation et traitement des demandes', 'Annulations, réclamations et contact']
    },
    cookieFact: 'L’inventaire des cookies et des autres stockages du navigateur reste à confirmer.',
    serviceTermFact: 'Le périmètre d’application de ces conditions sera défini avec les services effectivement activés.'
  },
  en: {
    serviceAbout: 'What the service covers', needs: 'When it can help', support: 'What the support may include',
    outcome: 'What the process gives you', scope: 'Scope and conditions', stableAction: 'Ask about foreign exchange',
    otherServices: 'Explore all services', next: 'Explore next', backAbout: 'Back to the SIRAX overview',
    historyHeading: 'The project so far', historyCurrent: 'The public site introduces SIRAX and its education, advisory and wealth management services.',
    historyPending: 'Founding dates, the team’s background and institutional milestones are pending confirmation before publication.',
    missionTitle: 'Our mission', missionPracticeTitle: 'The mission in practice',
    missionPractice: 'Provide clear starting points for understanding financial options, preparing a project and working out what to check before submitting a request.',
    visionPracticeTitle: 'An approach to future services',
    visionPractice: 'Develop services in response to identified needs and the conditions confirmed in each market.',
    topics: 'Sections', editorialIntro: 'Explore educational material and financial guides in preparation.',
    previewNote: 'This excerpt introduces the publication. The full text and publication date are pending approval.',
    viewPreview: 'Read preview', previous: 'Previous publication', nextArticle: 'Next publication',
    faqIntro: 'Find answers about your SIRAX account, services and how to get in touch.',
    faqAccount: 'SIRAX account', faqServices: 'Services and contact',
    faqSignIn: 'How do I access my account?', faqSignInText: 'Use your email address to sign in or create an account.',
    faqData: 'Data and documents', faqSupport: 'How can I outline a need for financial advice?',
    faqSupportText: 'Describe your situation and goals using the consultation form.',
    faqPrivacy: 'Where can I learn about my data?',
    faqPrivacyText: 'Visit the privacy page for the information currently under review.',
    faqStable: 'What does foreign exchange advice cover?',
    faqStableText: 'Use cases are under review. Supported assets, networks and operations will be listed after approval.',
    legalBadge: 'Provisional document', legalIntro: 'Working outline for review. The final text will be published after SIRAX has approved it.',
    legalTopics: 'Sections pending approval', legalLinks: 'Related documents',
    legalOutline: {
      legal: ['Publisher identity and contact details', 'Publication responsibility and hosting', 'Applicable company information'],
      privacy: ['Responsible organization and contact channels', 'Data, purposes and recipients', 'Retention periods and requests concerning personal data'],
      cookies: ['Inventory of cookies and other storage', 'Purposes, providers and durations', 'Preferences and controls'],
      terms: ['Scope of website use', 'Access, content and links', 'Contact and updates to these terms'],
      serviceTerms: ['Services covered and access conditions', 'Fees, confirmation and processing', 'Cancellations, complaints and contact']
    },
    cookieFact: 'The inventory of cookies and other browser storage is pending confirmation.',
    serviceTermFact: 'The scope of these terms will be defined for the services that are activated.'
  }
} as const;
