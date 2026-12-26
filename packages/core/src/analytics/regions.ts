// Where both sites ask before analytics starts: the EU, the rest of the EEA,
// the UK and Switzerland, told by a country code and by a clock's time zone.
// Where it is unclear, the lists ask. decision.ts reads them; nothing here
// touches the page, so the app and the landing page share one copy.

/** ISO 3166-1 alpha-2 codes, as Cloudflare's `loc` gives them. */
export const ASKED_COUNTRIES: readonly string[] = [
  // EU-27
  'AT',
  'BE',
  'BG',
  'HR',
  'CY',
  'CZ',
  'DK',
  'EE',
  'FI',
  'FR',
  'DE',
  'GR',
  'HU',
  'IE',
  'IT',
  'LV',
  'LT',
  'LU',
  'MT',
  'NL',
  'PL',
  'PT',
  'RO',
  'SK',
  'SI',
  'ES',
  'SE',
  // The rest of the EEA
  'IS',
  'LI',
  'NO',
  // The UK and Switzerland
  'GB',
  'CH',
  // EU territory with a code of its own, so an address there never reads as
  // outside: Åland, and the French outermost regions.
  'AX',
  'GF',
  'GP',
  'MF',
  'MQ',
  'RE',
  'YT',
  // Svalbard and Jan Mayen, Norway's, with a code of their own: when in
  // doubt, ask.
  'SJ',
]

const ASKED_COUNTRY_SET: ReadonlySet<string> = new Set(ASKED_COUNTRIES)

/** Cloudflare's codes for an address with no country: unknown, and Tor. */
const PLACELESS_COUNTRIES: ReadonlySet<string> = new Set(['', 'XX', 'T1'])

/** Europe/* zones outside the regions. */
const EUROPE_OUTSIDE: ReadonlySet<string> = new Set([
  'Europe/Moscow',
  'Europe/Kaliningrad',
  'Europe/Simferopol',
  'Europe/Volgograd',
  'Europe/Kirov',
  'Europe/Samara',
  'Europe/Saratov',
  'Europe/Ulyanovsk',
  'Europe/Astrakhan',
  'Europe/Istanbul',
  'Europe/Minsk',
])

/** Zones of the regions outside Europe/*: Iceland, Cyprus, the Canaries,
 *  Ceuta, Madeira, the Azores, the French outermost regions, and Svalbard
 *  and Jan Mayen. */
const INSIDE_ELSEWHERE: ReadonlySet<string> = new Set([
  'Atlantic/Reykjavik',
  'Asia/Nicosia',
  'Asia/Famagusta',
  'Atlantic/Canary',
  'Africa/Ceuta',
  'Atlantic/Madeira',
  'Atlantic/Azores',
  'America/Cayenne',
  'America/Guadeloupe',
  'America/Marigot',
  'America/Martinique',
  'Indian/Reunion',
  'Indian/Mayotte',
  'Arctic/Longyearbyen',
  'Atlantic/Jan_Mayen',
])

/** A clock that says nothing about where it is: UTC, as privacy-hardened
 *  browsers and many Linux desktops report it. An offset with no place
 *  (Etc/GMT-1) is not one of them: it goes to the country look-up. */
const PLACELESS_ZONES: ReadonlySet<string> = new Set([
  'UTC',
  'Etc/UTC',
  'Etc/UCT',
  'UCT',
  'GMT',
  'Etc/GMT',
  'Etc/GMT0',
  'Etc/GMT+0',
  'Etc/GMT-0',
  'Etc/Greenwich',
  'Etc/Universal',
  'Etc/Zulu',
  'Universal',
  'Zulu',
])

/**
 * Whether a clock in this IANA time zone is asked: one in the regions, and
 * one that names no place or none at all.
 */
export function clockAsks(timeZone: string): boolean {
  if (timeZone === '' || PLACELESS_ZONES.has(timeZone)) return true
  if (INSIDE_ELSEWHERE.has(timeZone)) return true
  return timeZone.startsWith('Europe/') && !EUROPE_OUTSIDE.has(timeZone)
}

/**
 * Whether an address in this country is asked: one in the regions, and one
 * whose country is missing or unknown.
 */
export function countryAsks(country: string | null | undefined): boolean {
  if (country === null || country === undefined) return true
  const code = country.trim().toUpperCase()
  return PLACELESS_COUNTRIES.has(code) || ASKED_COUNTRY_SET.has(code)
}
