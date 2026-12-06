export const sonatelContent = {
  history: {
    fr: 'Fondée en 1985, Sonatel lance la téléphonie mobile au Sénégal en 1996 et entre à la BRVM en 1998. Le groupe s’étend au Mali en 2002, en Guinée et en Guinée-Bissau en 2007, puis en Sierra Leone en 2016.',
    en: 'Founded in 1985, Sonatel launched mobile telephony in Senegal in 1996 and listed on the BRVM in 1998. It expanded into Mali in 2002, Guinea and Guinea-Bissau in 2007, and Sierra Leone in 2016.'
  },
  presence: {
    fr: 'Le groupe dessert cinq marchés. Ses principales filiales télécoms hors Sénégal sont Orange Mali, Orange Guinée, Orange Bissau et Orange Sierra Leone. Il commercialise ses offres sous les marques Orange et Orange Money.',
    en: 'The group serves five markets. Its main telecom subsidiaries outside Senegal are Orange Mali, Orange Guinée, Orange Bissau and Orange Sierra Leone. It offers services under the Orange and Orange Money brands.'
  },
  services: {
    fr: 'Téléphonie fixe et mobile, Internet et fibre, télévision et paiements mobiles via Orange Money. Au Sénégal, Orange Business propose aux entreprises des solutions de connectivité, de communication, de cloud et de cybersécurité.',
    en: 'Fixed and mobile telephony, internet and fibre, television, and mobile payments through Orange Money. In Senegal, Orange Business provides connectivity, communications, cloud and cybersecurity services to businesses.'
  },
  businessSource: 'https://solutions.orangebusiness.sn/',
  split: {
    date: '2026-10-26', ratio: 10,
    source: 'https://www.brvm.org/fr/sonatel-sn-fractionnement-de-laction'
  },
  annual: {
    publishedAt: '2026-02-16',
    statements: 'https://www.brvm.org/fr/sonatel-sn-etats-financiers-et-attestation-des-commissaires-aux-comptes-exercice-2025',
    release: 'https://sonatel.sn/resultats-consolides-du-groupe-sonatel-senegal-mali-guinee-guinee-bissau-sierra-leone-au-31-decembre-2025/',
    // Amounts are in billions of XOF. EBITDAAL and investment follow the group's release.
    periods: [
      { year: 2024, revenue: 1776.4, netIncome: 393.7, operatingIncome: 619.5, ebitdaal: 839.2, capex: 300.5 },
      { year: 2025, revenue: 1923.1, netIncome: 413.6, operatingIncome: 669.8, ebitdaal: 921.2, capex: 288.6 }
    ],
    revenueChange: 8.3,
    netIncomeChange: 5.1
  },
  interim: {
    periodEnd: '2026-09-30', publishedAt: '2026-10-29',
    revenue: 1583, netIncome: 354, ebitdaal: 769,
    source: 'https://www.brvm.org/fr/node/1568557'
  },
  dividend: {
    year: 2025, netPerShare: 1740, announcedAt: '2026-04-23', paymentDate: '2026-05-26',
    source: 'https://www.brvm.org/fr/node/1493193'
  }
} as const;
