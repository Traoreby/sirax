export const sonatelContent = {
  history: {
    fr: 'Sonatel est créée au Sénégal en 1985 et y lance la téléphonie mobile en 1996. Après sa privatisation et son introduction à la BRVM en 1998, le groupe s’implante au Mali en 2002, en Guinée et en Guinée-Bissau en 2007, puis en Sierra Leone en 2016.',
    en: 'Sonatel was founded in Senegal in 1985 and launched mobile telephony there in 1996. After privatisation and its BRVM listing in 1998, the group expanded into Mali in 2002, Guinea and Guinea-Bissau in 2007, and Sierra Leone in 2016.'
  },
  presence: {
    fr: 'Basé au Sénégal, le groupe dessert cinq marchés ouest-africains. Ses filiales télécoms comprennent Orange Mali, Orange Guinée, Orange Bissau et Orange Sierra Leone. Orange est sa marque commerciale et Orange Money sa marque de services financiers mobiles.',
    en: 'Based in Senegal, the group serves five West African markets. Its telecom subsidiaries include Orange Mali, Orange Guinée, Orange Bissau and Orange Sierra Leone. Orange is its commercial brand and Orange Money its mobile financial services brand.'
  },
  services: {
    fr: 'Pour les particuliers, Sonatel propose la téléphonie fixe et mobile, la fibre, l’Internet mobile, la télévision et les paiements mobiles. Au Sénégal, Orange Business propose notamment la connectivité, les communications, le cloud et la cybersécurité aux entreprises.',
    en: 'Sonatel offers consumers fixed and mobile telephony, fibre, mobile internet, television and mobile payments. In Senegal, Orange Business provides connectivity, communications, cloud and cybersecurity services to businesses.'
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
