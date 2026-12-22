import { verifiedCompanyDocuments } from '../core/companyDocuments';
import type { CompanyDocument } from '../core/companyDocuments';
import archiveDocuments from './companyArchiveDocuments.json';
import catalogue from '../../supabase/brvm-data-pilot/fixtures/catalogue-2026-12-09.json';

const brvm = 'https://www.brvm.org';
const files = `${brvm}/sites/default/files/`;

type SonatelEntry = Omit<CompanyDocument, 'symbol' | 'company' | 'format' | 'language' | 'verifiedAt' | 'status' | 'originalFilename'>;

const sonatelEntries: readonly SonatelEntry[] = [
  {
    id: 'annual-2025', officialTitle: 'Rapport annuel Sonatel 2025', englishTitle: 'Sonatel 2025 annual report',
    category: 'annual', type: 'annualReport', year: 2025, period: 'year', publishedAt: '2026-04-16', publisher: 'Sonatel',
    sourceUrl: 'https://sonatel.sn/decouvrez-le-rapport-annuel-2025-du-groupe-sonatel/',
    fileUrl: 'https://sonatel.sn/wp-content/uploads/2026/04/R.A_SONATEL-25_WEB_VF.pdf', bytes: 4502928
  },
  {
    id: 'annual-2024', officialTitle: 'SONATEL SENEGAL : Rapport d’activités annuel - Exercice 2024', englishTitle: 'Sonatel Senegal — 2024 annual activity report',
    category: 'annual', type: 'annualReport', year: 2024, period: 'year', publishedAt: '2025-04-18', publisher: 'BRVM',
    sourceUrl: `${brvm}/fr/node/1210129`, fileUrl: files + '20250418_-_rapport_dactivites_annuel_-_exercice_2024_-_sonatel_sn.pdf', bytes: 2762509
  },
  {
    id: 'statements-2025', officialTitle: 'SONATEL SN : États financiers et attestation des Commissaires Aux Comptes – Exercice 2025', englishTitle: 'Sonatel — 2025 financial statements and auditors’ attestation',
    category: 'financial', type: 'statements', year: 2025, period: 'year', publishedAt: '2026-02-16', publisher: 'BRVM',
    sourceUrl: `${brvm}/fr/sonatel-sn-etats-financiers-et-attestation-des-commissaires-aux-comptes-exercice-2025`,
    fileUrl: files + '20260216_-_etats_financiers_2025_et_attestation_des_cac_-_sonatel_sn.pdf', bytes: 1385999
  },
  {
    id: 'statements-2024', officialTitle: 'SONATEL SENEGAL : États financiers - Exercice 2024', englishTitle: 'Sonatel Senegal — 2024 financial statements',
    category: 'financial', type: 'statements', year: 2024, period: 'year', publishedAt: '2025-02-22', publisher: 'BRVM',
    sourceUrl: `${brvm}/fr/sonatel-senegal-etats-financiers-exercice-2024`, fileUrl: files + '20250221_-_etats_financiers_-_exercice_2024_-_sonatel_sn.pdf', bytes: 2352503
  },
  {
    id: 'statements-2023', officialTitle: 'SONATEL SENEGAL : États financiers - Exercice 2023', englishTitle: 'Sonatel Senegal — 2023 financial statements',
    category: 'financial', type: 'statements', year: 2023, period: 'year', publishedAt: '2024-02-23', publisher: 'BRVM',
    sourceUrl: `${brvm}/fr/sonatel-senegal-etats-financiers-exercice-2023`, fileUrl: files + '20240222_-_etats_financiers_-_exercice_2023_-_sonatel_sn.pdf', bytes: 1411165
  },
  {
    id: 'activities-2026-q1', officialTitle: 'SONATEL SN : Rapport d’activités - 1er trimestre 2026', englishTitle: 'Sonatel — First-quarter 2026 activity report',
    category: 'interim', type: 'activityReport', year: 2026, period: 'q1', publishedAt: '2026-04-17', publisher: 'BRVM',
    sourceUrl: `${brvm}/fr/node/1490757`, fileUrl: files + '20260417_-_rapport_dactivites_-_1er_trimestre_2026_-_sonatel_sn.pdf', bytes: 740607
  },
  {
    id: 'activities-2026-h1', officialTitle: 'SONATEL SN : Rapport d’activités - 1er semestre 2026', englishTitle: 'Sonatel — First-half 2026 activity report',
    category: 'interim', type: 'activityReport', year: 2026, period: 'h1', publishedAt: '2026-07-25', publisher: 'BRVM',
    sourceUrl: `${brvm}/fr/sonatel-sn-rapport-dactivites-1er-semestre-2026`, fileUrl: files + '20260724_-_rapport_dactivites_-_1er_semestre_2026_-_sonatel_sn.pdf', bytes: 1106596
  },
  {
    id: 'activities-2026-9m', officialTitle: 'SONATEL SN : Rapport d’activités - 3e trimestre 2026', englishTitle: 'Sonatel — Third-quarter 2026 activity report',
    category: 'interim', type: 'activityReport', year: 2026, period: 'nineMonths', publishedAt: '2026-10-29', publisher: 'BRVM',
    sourceUrl: `${brvm}/fr/node/1568557`, fileUrl: files + '20261029_-_rapport_dactivites_-_3e_trimestre_2026_-_sonatel_sn.pdf', bytes: 1172718
  },
  {
    id: 'press-2026-h1', officialTitle: 'SONATEL SN - Communiqué de Presse', englishTitle: 'Sonatel — First-half 2026 press release',
    category: 'announcements', type: 'pressRelease', year: 2026, period: 'h1', publishedAt: '2026-07-27', publisher: 'Sonatel · BRVM',
    sourceUrl: `${brvm}/fr/sonatel-sn-communique-de-presse-1`, fileUrl: files + '20260724_-_communique_de_presse_-_sonatel_sn_0.pdf', bytes: 124529
  },
  {
    id: 'dividend-2025', officialTitle: 'SONATEL SN : Paiement de dividendes - Exercice 2025', englishTitle: 'Sonatel — 2025 dividend payment notice',
    category: 'corporateActions', type: 'dividendNotice', year: 2025, period: 'year', publishedAt: '2026-04-23', publisher: 'BRVM',
    sourceUrl: `${brvm}/fr/node/1493193`, fileUrl: files + '20260423_-_avis_ndeg111_brvmdg_-_paiement_de_dividendes_exo_2025_-_sonatel_sn.pdf', bytes: 310985
  },
  {
    id: 'dividend-2024', officialTitle: 'SONATEL SENEGAL : Paiement de dividendes - Exercice 2024', englishTitle: 'Sonatel Senegal — 2024 dividend payment notice',
    category: 'corporateActions', type: 'dividendNotice', year: 2024, period: 'year', publishedAt: '2025-04-18', publisher: 'BRVM',
    sourceUrl: `${brvm}/fr/node/1210114`, fileUrl: files + '20250418_-_avis_ndeg082_brvmdg_-_paiement_de_dividendes_exo_2024_-_sonatel.pdf', bytes: 283273
  },
  {
    id: 'dividend-2023', officialTitle: 'SONATEL SN : Paiement de dividendes - Exercice 2023', englishTitle: 'Sonatel — 2023 dividend payment notice',
    category: 'corporateActions', type: 'dividendNotice', year: 2023, period: 'year', publishedAt: '2024-04-26', publisher: 'BRVM',
    sourceUrl: `${brvm}/fr/sonatel-sn-paiement-de-dividendes-exercice-2023`, fileUrl: files + '20240426_-_avis_ndeg080_brvmdg_-_paiement_de_dividendes_exo_2023_-_sonatel.pdf', bytes: 212885
  },
  {
    id: 'split-2026', officialTitle: 'SONATEL SN : Fractionnement de l’action', englishTitle: 'Sonatel — Share split notice',
    category: 'corporateActions', type: 'splitNotice', year: 2026, period: 'event', publishedAt: '2026-10-12', publisher: 'BRVM',
    sourceUrl: `${brvm}/fr/sonatel-sn-fractionnement-de-laction`, fileUrl: files + '20261012_-_avis_ndeg304_brvmdg_-_fractionnement_de_laction_sonatel_sn.pdf', bytes: 317328
  },
  {
    id: 'amf-2023-427', officialTitle: 'Décision n° AMF-UMOA / 2023 / 427 — Agrément du FCTC Sonatel', englishTitle: 'AMF-UMOA Decision No. 2023/427 — FCTC Sonatel authorisation',
    category: 'regulatory', type: 'regulatoryDecision', year: 2023, period: 'event', publishedAt: '2023-12-21', publisher: 'AMF-UMOA · BRVM',
    sourceUrl: files + 'boc_20231221_2.pdf',
    fileUrl: files + 'decision_ndegamf-umoa-2023-427_-_portant_agrement_du_ftct_sonatel_et_des_compartiments_fctc_sonatel_c-1_640_2023-2028_et_fctc_sonatel_c-2_660_2023-2030_sur_le_mfr_0.pdf', bytes: 5189726
  }
];

const documents: readonly CompanyDocument[] = [...sonatelEntries.map(entry => ({
  ...entry, symbol: 'SNTS', company: 'Sonatel', format: 'PDF', language: 'fr', verifiedAt: '2026-12-06', status: 'available',
  originalFilename: entry.fileUrl?.split('/').at(-1)
} satisfies CompanyDocument)), ...archiveDocuments.map(entry => ({
  ...entry, id: entry.symbol.toLowerCase() + '-archive-' + entry.year + '-' + entry.period,
  company: catalogue.records.find(issuer => issuer.symbol === entry.symbol)?.name ?? entry.symbol,
  format: 'PDF', language: 'fr', verifiedAt: '2026-12-20', publisher: 'BRVM',
  originalFilename: entry.fileUrl.split('/').at(-1)
} as CompanyDocument))];

export function companyDocuments(symbol: string) {
  return verifiedCompanyDocuments(documents, symbol);
}
