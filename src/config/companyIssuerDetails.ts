import catalogue from '../../supabase/brvm-data-pilot/fixtures/catalogue-2026-12-09.json';
import archiveSlugs from './companyArchiveSlugs.json';
import type { CatalogueIssuer } from '../core/market';

const brvm = 'https://www.brvm.org';
const directory = brvm + '/fr/emetteurs/societes-cotees';

const websites: Record<string, {url: string; source: string}> = {
  BNBC: {url: 'http://www.bernabeafrique.com/bernabe-ci.html?lang=fr', source: directory},
  BOAN: {url: 'https://www.boaniger.com', source: directory},
  BOAS: {url: 'https://www.boasenegal.com', source: directory},
  CIEC: {url: 'http://www.cie.ci', source: directory + '?page=1'},
  ECOC: {url: 'https://www.ecobank.com', source: directory + '?page=1'},
  ETIT: {url: 'https://www.ecobank.com', source: directory + '?page=1'},
  ONTBF: {url: 'https://moov-africa.bf', source: directory + '?page=1'},
  TTLC: {url: 'https://totalenergies.ci', source: directory + '?page=4'},
  TTLS: {url: 'https://totalenergies.sn', source: directory + '?page=4'},
  SHEC: {url: 'https://www.vivoenergy.com', source: directory + '?page=4'}
};

const supplementary: Record<string, {fr: string; en: string; source: string; listingDate?: string}> = {
  ABJC: {fr:'Le profil de la BRVM classe Servair Abidjan dans la distribution et indique une première cotation le 31 mars 2000.', en:'The BRVM issuer profile identifies distribution as Servair Abidjan’s activity and records its first listing on 31 March 2000.', source:brvm+'/fr/emetteurs/societes-cotees/servair-abidjan', listingDate:'2000-03-31'},
  CABC: {fr:'La Société Ivoirienne de Câbles exerce dans le secteur industriel. Son profil BRVM indique une première cotation le 16 septembre 1998.', en:'Société Ivoirienne de Câbles operates in the industrial sector. Its BRVM profile records its first listing on 16 September 1998.', source:brvm+'/fr/emetteurs/societes-cotees/societe-ivoirienne-de-cables-sicable', listingDate:'1998-09-16'},
  CIEC: {fr:'La Compagnie Ivoirienne d’Électricité relève du secteur des services publics. Son profil d’émetteur indique une première cotation le 16 septembre 1998.', en:'Compagnie Ivoirienne d’Électricité is classified as a utility. The issuer profile records its first listing on 16 September 1998.', source:brvm+'/fr/emetteurs/societes-cotees/compagnie-ivoirienne-delectricite-cie-ci', listingDate:'1998-09-16'},
  BBGC: {fr:'Bridge Bank Group Côte d’Ivoire exerce des activités de crédit et de collecte de dépôts auprès de la clientèle. La banque a intégré la cote le 24 septembre 2026.', en:'Bridge Bank Group Côte d’Ivoire provides customer lending and deposit services. The bank joined the exchange on 24 September 2026.', source:brvm+'/sites/default/files/20261028_-_rapport_dactivites_-_3e_trimestre_2026_-_bridge_bank_group_ci.pdf'},
  ORAC: {fr:'Orange Côte d’Ivoire publie des résultats consolidés pour ses activités en Côte d’Ivoire, au Burkina Faso et au Libéria, dont les services de données mobiles, de téléphonie et de fibre.', en:'Orange Côte d’Ivoire reports consolidated results for operations in Côte d’Ivoire, Burkina Faso and Liberia, including mobile data, voice and fibre services.', source:brvm+'/sites/default/files/20261028_-_rapport_dactivites_-_3e_trimestre_2026_-_orange_ci.pdf'},
  SHEC: {fr:'Vivo Energy Côte d’Ivoire intervient dans la distribution de carburants, de lubrifiants et de butane, notamment via ses activités de réseau et ses clients professionnels.', en:'Vivo Energy Côte d’Ivoire distributes fuels, lubricants and butane through its retail network and commercial operations.', source:brvm+'/sites/default/files/20261117_-_rapport_dactivites_-_3e_trimestre_2026_-_vivo_energy_ci.pdf'},
  SCRC: {fr:'Sucrivoire produit du sucre sur les sites de Zuénoula et de Borotou-Koro, avec des campagnes agricoles et industrielles saisonnières.', en:'Sucrivoire produces sugar at its Zuénoula and Borotou-Koro facilities through seasonal agricultural and industrial campaigns.', source:brvm+'/sites/default/files/20261102_-_rapport_dactivites_-_1er_semestre_2026_-_sucrivoire_ci.pdf'},
  SDCC: {fr:'SODECI exerce des activités liées à l’eau, aux services d’assainissement et aux travaux de branchement.', en:'SODECI operates in water services, sanitation and connection works.', source:brvm+'/sites/default/files/20261030_-_rapport_dactivites_-_3e_trimestre_2026_-_sode_ci.pdf'},
  LNBB: {fr:'La Loterie Nationale du Bénin exploite des jeux de loterie, des paris sportifs et des produits de grattage.', en:'Loterie Nationale du Bénin operates lottery games, sports betting and scratch-card products.', source:brvm+'/sites/default/files/20260731_-_rapport_dactivites_et_rapport_dexamen_limite_des_cacs-_1er_semestre_2026_-_lnb_bn.pdf'},
  TTLC: {fr:'TotalEnergies Marketing Côte d’Ivoire commercialise des produits énergétiques via son réseau de stations, le GPL, les lubrifiants et les activités destinées aux entreprises.', en:'TotalEnergies Marketing Côte d’Ivoire markets energy products through its service stations, LPG and lubricant operations, and business customers.', source:brvm+'/sites/default/files/20261027_-_rapport_dactivites_-_1er_semestre_2026_-_totalenergies_marketing_ci.pdf'},
  SPHC: {fr:'La Société Africaine de Plantations d’Hévéas intervient dans la filière du caoutchouc naturel.', en:'Société Africaine de Plantations d’Hévéas operates in the natural rubber industry.', source:brvm+'/sites/default/files/20260429_-_rapport_dactivites_-_1er_trimestre_2026_-_saph_ci.pdf'},
  SAFC: {fr:'SAFCA, sous le nom commercial Alios Finance Côte d’Ivoire, propose notamment du crédit-bail et des financements d’équipement.', en:'SAFCA, trading as Alios Finance Côte d’Ivoire, provides leasing and equipment financing among its services.', source:'https://bfin.brvm.org/boc/BOC_JOUR/BOC_20260413.pdf#page=55'},
  PALC: {fr:'PALMCI exerce notamment une activité de collecte de régimes de palme auprès de planteurs ivoiriens.', en:'PALMCI’s activities include collecting oil palm fruit bunches from Ivorian growers.', source:brvm+'/sites/default/files/20250626_-_rapport_annuel_-_exercice_2024_-_palm_ci.pdf#page=93'},
  SIVC: {fr:'Les archives de la BRVM conservent les publications d’Erium sous son ancien nom Air Liquide Côte d’Ivoire.', en:'The BRVM archives retain Erium’s publications under its former name Air Liquide Côte d’Ivoire.', source:brvm+'/en/node/325'}
};

export function companyArchive(symbol: string): string | undefined {
  const slug = Object.hasOwn(archiveSlugs, symbol) ? (archiveSlugs as Record<string, string>)[symbol] : undefined;
  return slug ? brvm + '/fr/rapports-societe-cotes/' + slug : undefined;
}

export function companyIssuerDetails(issuer: CatalogueIssuer) {
  const record = catalogue.records.find(row => row.symbol === issuer.symbol);
  const detail = supplementary[issuer.symbol];
  const website = record?.website ? {url:record.website, source:record.websiteSource} : websites[issuer.symbol];
  return {
    issuer: {...issuer, listingDate:issuer.listingDate ?? detail?.listingDate ?? record?.listingDate,
      website:issuer.website ?? website?.url, websiteSource:issuer.websiteSource ?? website?.source,
      detailSource:issuer.detailSource ?? record?.detailSource},
    detail, archive: companyArchive(issuer.symbol)
  };
}
