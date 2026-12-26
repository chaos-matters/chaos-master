// The cookie that keeps a visitor's answer about analytics, and Google's own
// cookies that a no takes away. Strings only: the page that reads and writes
// document.cookie is packages/app/src/lib/analytics/analytics.ts.
//
// The answer is one word and its version, and no id. The two live sites,
// lumenapeiron.com and about.lumenapeiron.com, share one cookie on the
// parent domain, so one answer counts for both. The two dev sites share one
// of their own, under another name on dev.lumenapeiron.com: the live cookie
// reaches the dev hosts too, and is never read there, so an answer given on
// dev never counts for the live sites. Every other host (a pull request's
// preview, an older address) keeps a cookie of its own.
import type { AnalyticsAnswer } from './decision'

/** The version of the question. A cookie of another version is no answer,
 *  so changing what is asked asks everybody again. */
export const ANSWER_VERSION = 1

/** About six months. */
export const ANSWER_MAX_AGE_SECONDS = 182 * 24 * 60 * 60

const LIVE_DOMAIN = 'lumenapeiron.com'
const DEV_DOMAIN = 'dev.lumenapeiron.com'
const LIVE_NAME = 'la_analytics'
const DEV_NAME = 'la_analytics_dev'

export interface AnswerCookieSpot {
  name: string
  /** The Domain attribute, or null for a cookie of the host alone. */
  domain: string | null
}

function normalHost(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/\.$/, '')
}

/** Where `hostname` keeps the answer. */
export function answerCookieSpot(hostname: string): AnswerCookieSpot {
  const host = normalHost(hostname)
  if (host === DEV_DOMAIN || host === `about.${DEV_DOMAIN}`) {
    return { name: DEV_NAME, domain: DEV_DOMAIN }
  }
  if (host === LIVE_DOMAIN || host === `about.${LIVE_DOMAIN}`) {
    return { name: LIVE_NAME, domain: LIVE_DOMAIN }
  }
  return { name: LIVE_NAME, domain: null }
}

/** The document.cookie string that stores `answer` on `hostname`. */
export function answerCookie(
  answer: AnalyticsAnswer,
  hostname: string,
): string {
  const spot = answerCookieSpot(hostname)
  const domain = spot.domain === null ? '' : `; Domain=${spot.domain}`
  return `${spot.name}=v${ANSWER_VERSION}-${answer}; Max-Age=${ANSWER_MAX_AGE_SECONDS}; Path=/${domain}; SameSite=Lax; Secure`
}

function cookiePairs(cookieHeader: string): [string, string][] {
  const pairs: [string, string][] = []
  for (const part of cookieHeader.split(';')) {
    const at = part.indexOf('=')
    if (at < 0) continue
    pairs.push([part.slice(0, at).trim(), part.slice(at + 1).trim()])
  }
  return pairs
}

/** The answer stored for `hostname` in a document.cookie string, or null. */
export function readAnswer(
  cookieHeader: string,
  hostname: string,
): AnalyticsAnswer | null {
  const { name } = answerCookieSpot(hostname)
  const value = new RegExp(`^v${ANSWER_VERSION}-(yes|no)$`)
  for (const [key, raw] of cookiePairs(cookieHeader)) {
    if (key !== name) continue
    const match = value.exec(raw)
    if (match) return match[1] as AnalyticsAnswer
  }
  return null
}

/** Google Analytics' cookies: _ga, _ga_<stream>, and the older _gid and
 *  _gat. */
const GOOGLE_COOKIE = /^(_ga(_.+)?|_gid|_gat(_.+)?)$/

/** The names of Google Analytics' cookies in a document.cookie string. */
export function googleCookieNames(cookieHeader: string): string[] {
  return cookiePairs(cookieHeader)
    .map(([key]) => key)
    .filter((key) => GOOGLE_COOKIE.test(key))
}

/**
 * Every domain a cookie of `hostname` may have been set on: the host alone
 * (''), then the host and each parent short of the top-level domain. Google
 * writes _ga to the widest domain it can, and a cookie goes only when it is
 * removed the way it was set. An address or a name with no dot has only the
 * host.
 */
export function cookieDomains(hostname: string): string[] {
  const host = normalHost(hostname)
  const address = /^[\d.]+$/.test(host) || host.startsWith('[')
  if (address || !host.includes('.')) return ['']
  const labels = host.split('.')
  const domains = ['']
  for (let i = 0; i < labels.length - 1; i++) {
    domains.push(labels.slice(i).join('.'))
  }
  return domains
}

/** The document.cookie strings that remove cookie `name` on `hostname`. */
export function expiredCookies(name: string, hostname: string): string[] {
  return cookieDomains(hostname).map(
    (domain) =>
      `${name}=; Max-Age=0; Path=/${domain === '' ? '' : `; Domain=${domain}`}`,
  )
}
