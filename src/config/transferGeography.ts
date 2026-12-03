export type TransferZone = 'uemoa' | 'asia' | 'restOfWorld';

// UEMOA member states and the UN M49 geographic grouping for Asia.
// Taiwan is also classified geographically in Asia for the country selector.
const uemoa = ['BJ', 'BF', 'CI', 'GW', 'ML', 'NE', 'SN', 'TG'];
const asia = [
  'AE', 'AF', 'AM', 'AZ', 'BD', 'BH', 'BN', 'BT', 'CN', 'CY', 'GE', 'HK', 'ID', 'IL', 'IN', 'IQ',
  'IR', 'JO', 'JP', 'KG', 'KH', 'KP', 'KR', 'KW', 'KZ', 'LA', 'LB', 'LK', 'MM', 'MN', 'MO', 'MV',
  'MY', 'NP', 'OM', 'PH', 'PK', 'PS', 'QA', 'SA', 'SG', 'SY', 'TH', 'TJ', 'TL', 'TM', 'TR', 'TW',
  'UZ', 'VN', 'YE'
];

const isoCountriesAndTerritories = `
  AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ
  CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR
  GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM
  JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP
  MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY
  QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN
  TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW
`.trim().split(/\s+/);

const memberCountries = new Set([...uemoa, ...asia]);
export const countriesByZone: Readonly<Record<TransferZone, readonly string[]>> = {
  uemoa,
  asia,
  restOfWorld: isoCountriesAndTerritories.filter(code => !memberCountries.has(code))
};

// These are input defaults only. Operational country and currency pairs are configured separately.
export const defaultTransferCurrencies: Readonly<Partial<Record<string, string>>> = {
  ...Object.fromEntries(uemoa.map(code => [code, 'XOF'])),
  AU: 'AUD', CA: 'CAD', CH: 'CHF', CN: 'CNY', DE: 'EUR', FR: 'EUR', GB: 'GBP', GH: 'GHS',
  ID: 'IDR', IN: 'INR', JP: 'JPY', KR: 'KRW', MA: 'MAD', NG: 'NGN', PK: 'PKR', SG: 'SGD',
  TH: 'THB', US: 'USD', VN: 'VND'
};
