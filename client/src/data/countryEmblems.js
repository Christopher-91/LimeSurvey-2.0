/**
 * Official Coat of Arms / National Emblem registry for all 17 supported electoral jurisdictions.
 * Assets are stored locally in client/public/assets/coats-of-arms/{iso}.svg for instant offline loading.
 */

export const COUNTRY_EMBLEMS = [
  // Western Europe (12)
  {
    iso: 'GB',
    name: 'United Kingdom',
    officialName: 'UNITED KINGDOM OF GREAT BRITAIN AND NORTHERN IRELAND',
    emblemTitle: 'Royal Coat of Arms of the United Kingdom',
    svgPath: '/assets/coats-of-arms/gb.svg',
    aliases: ['uk', 'great britain', 'britain', 'england'],
  },
  {
    iso: 'FR',
    name: 'France',
    officialName: 'FRENCH REPUBLIC',
    emblemTitle: 'National Emblem of France',
    svgPath: '/assets/coats-of-arms/fr.svg',
    aliases: ['french republic', 'republique francaise'],
  },
  {
    iso: 'DE',
    name: 'Germany',
    officialName: 'FEDERAL REPUBLIC OF GERMANY',
    emblemTitle: 'Coat of Arms of Germany (Bundesadler)',
    svgPath: '/assets/coats-of-arms/de.svg',
    aliases: ['federal republic of germany', 'deutschland'],
  },
  {
    iso: 'NL',
    name: 'Netherlands',
    officialName: 'KINGDOM OF THE NETHERLANDS',
    emblemTitle: 'Coat of Arms of the Netherlands',
    svgPath: '/assets/coats-of-arms/nl.svg',
    aliases: ['the netherlands', 'holland'],
  },
  {
    iso: 'BE',
    name: 'Belgium',
    officialName: 'KINGDOM OF BELGIUM',
    emblemTitle: 'Coat of Arms of Belgium',
    svgPath: '/assets/coats-of-arms/be.svg',
    aliases: ['kingdom of belgium'],
  },
  {
    iso: 'LU',
    name: 'Luxembourg',
    officialName: 'GRAND DUCHY OF LUXEMBOURG',
    emblemTitle: 'Coat of Arms of Luxembourg',
    svgPath: '/assets/coats-of-arms/lu.svg',
    aliases: ['grand duchy of luxembourg'],
  },
  {
    iso: 'CH',
    name: 'Switzerland',
    officialName: 'SWISS CONFEDERATION',
    emblemTitle: 'Coat of Arms of Switzerland',
    svgPath: '/assets/coats-of-arms/ch.svg',
    aliases: ['swiss confederation', 'helvetia'],
  },
  {
    iso: 'AT',
    name: 'Austria',
    officialName: 'REPUBLIC OF AUSTRIA',
    emblemTitle: 'Coat of Arms of Austria',
    svgPath: '/assets/coats-of-arms/at.svg',
    aliases: ['republic of austria'],
  },
  {
    iso: 'IE',
    name: 'Ireland',
    officialName: 'REPUBLIC OF IRELAND',
    emblemTitle: 'Coat of Arms of Ireland (Harp)',
    svgPath: '/assets/coats-of-arms/ie.svg',
    aliases: ['republic of ireland', 'eire'],
  },
  {
    iso: 'ES',
    name: 'Spain',
    officialName: 'KINGDOM OF SPAIN',
    emblemTitle: 'Coat of Arms of Spain',
    svgPath: '/assets/coats-of-arms/es.svg',
    aliases: ['kingdom of spain', 'espana'],
  },
  {
    iso: 'PT',
    name: 'Portugal',
    officialName: 'PORTUGUESE REPUBLIC',
    emblemTitle: 'Coat of Arms of Portugal',
    svgPath: '/assets/coats-of-arms/pt.svg',
    aliases: ['portuguese republic'],
  },
  {
    iso: 'IT',
    name: 'Italy',
    officialName: 'ITALIAN REPUBLIC',
    emblemTitle: 'Emblem of Italy',
    svgPath: '/assets/coats-of-arms/it.svg',
    aliases: ['italian republic', 'italia'],
  },

  // North America (2)
  {
    iso: 'US',
    name: 'United States',
    officialName: 'UNITED STATES OF AMERICA',
    emblemTitle: 'Great Seal of the United States',
    svgPath: '/assets/coats-of-arms/us.svg',
    aliases: ['usa', 'united states of america', 'u.s.', 'u.s.a.'],
  },
  {
    iso: 'CA',
    name: 'Canada',
    officialName: 'CANADA',
    emblemTitle: 'Coat of Arms of Canada',
    svgPath: '/assets/coats-of-arms/ca.svg',
    aliases: ['dominion of canada'],
  },

  // Asia-Pacific (3)
  {
    iso: 'JP',
    name: 'Japan',
    officialName: 'STATE OF JAPAN',
    emblemTitle: 'Imperial Seal of Japan (Chrysanthemum Seal)',
    svgPath: '/assets/coats-of-arms/jp.svg',
    aliases: ['state of japan', 'nippon'],
  },
  {
    iso: 'KR',
    name: 'South Korea',
    officialName: 'REPUBLIC OF KOREA',
    emblemTitle: 'National Emblem of South Korea',
    svgPath: '/assets/coats-of-arms/kr.svg',
    aliases: ['republic of korea', 'korea'],
  },
  {
    iso: 'AU',
    name: 'Australia',
    officialName: 'COMMONWEALTH OF AUSTRALIA',
    emblemTitle: 'Commonwealth Coat of Arms of Australia',
    svgPath: '/assets/coats-of-arms/au.svg',
    aliases: ['commonwealth of australia'],
  },
];

const EMBLEM_BY_KEY = new Map();

for (const entry of COUNTRY_EMBLEMS) {
  EMBLEM_BY_KEY.set(entry.iso.toLowerCase(), entry);
  EMBLEM_BY_KEY.set(entry.name.toLowerCase(), entry);
  EMBLEM_BY_KEY.set(entry.officialName.toLowerCase(), entry);
  for (const alias of entry.aliases || []) {
    EMBLEM_BY_KEY.set(alias.toLowerCase(), entry);
  }
}

/**
 * Look up a country emblem entry by ISO-3166 alpha-2 code or normalized country name.
 * @param {string} countryOrIso
 */
export function getCountryEmblem(countryOrIso) {
  if (!countryOrIso || typeof countryOrIso !== 'string') {
    return null;
  }
  const normalized = countryOrIso.trim().toLowerCase();
  if (!normalized) {
    return null;
  }
  return EMBLEM_BY_KEY.get(normalized) || null;
}
