// Who is asked before analytics starts, as a pure function of what a page
// knows: the visitor's stored answer, the clock, and the country Cloudflare
// reads from the address. The clock comes first and needs no request; the
// country is looked up only for a clock outside the regions, and is never
// stored. Whenever one of them is in doubt, the visitor is asked.
import { clockAsks, countryAsks } from './regions'

export type AnalyticsAnswer = 'yes' | 'no'

/**
 * What a page does: start analytics without a word, keep it off, show the
 * question, or look the country up first.
 */
export type AnalyticsStart = 'count' | 'decline' | 'ask' | 'look-up'

export interface AnalyticsFacts {
  /** The answer the visitor gave before, or null. */
  answer: AnalyticsAnswer | null
  /** The IANA time zone of the visitor's clock, '' when it gives none. */
  timeZone: string
  /** The country code, once looked up: undefined before the look-up, null
   *  when it failed or gave no country. */
  country?: string | null
}

export function decide(facts: AnalyticsFacts): AnalyticsStart {
  if (facts.answer === 'yes') return 'count'
  if (facts.answer === 'no') return 'decline'
  if (clockAsks(facts.timeZone)) return 'ask'
  if (facts.country === undefined) return 'look-up'
  return countryAsks(facts.country) ? 'ask' : 'count'
}

/**
 * The country in an answer from Cloudflare's /cdn-cgi/trace, one `key=value`
 * per line, or null when it has no `loc` line or an empty one.
 */
export function countryFromTrace(body: string): string | null {
  for (const line of body.split(/\r?\n/)) {
    if (!line.startsWith('loc=')) continue
    const code = line.slice(4).trim().toUpperCase()
    return code === '' ? null : code
  }
  return null
}
