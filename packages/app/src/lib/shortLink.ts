/**
 * Single source of truth for shortened `?s=` link lifetimes, KV grace retention,
 * metadata expiry checks, and visitor-facing copy shared between the Cloudflare
 * Worker, the share dialog, and the app's link loader.
 */

const DAY_SECONDS = 24 * 60 * 60

/** Days a short `?s=` link stays open to visitors (two years). */
export const SHORT_LINK_TTL_DAYS = 730

/** Extra days an expired short link stays in KV so it can still be restored. */
export const SHORT_LINK_GRACE_DAYS = 90

export const SHORT_LINK_TTL_SECONDS = SHORT_LINK_TTL_DAYS * DAY_SECONDS
export const SHORT_LINK_GRACE_SECONDS = SHORT_LINK_GRACE_DAYS * DAY_SECONDS
/** Total seconds a short link and its OG preview text stay in KV (TTL + grace). */
export const SHORT_LINK_STORE_TTL_SECONDS =
  SHORT_LINK_TTL_SECONDS + SHORT_LINK_GRACE_SECONDS

export const SHORT_LINK_EXPIRED_MESSAGE = 'This short link has expired.'
export const SHORT_LINK_NOT_FOUND_MESSAGE =
  'The shared link could not be found or has expired.'

/**
 * KV metadata on a short-link entry: `until` is the Unix timestamp in seconds
 * when the link ends for visitors. The entry's KV expiration is `until` plus
 * `SHORT_LINK_GRACE_SECONDS`.
 */
export interface ShortLinkMetadata {
  until?: number
}

/**
 * Compute the visitor end time (`until`) and KV store expiration (`expiration`),
 * both in Unix seconds, for a short link created at `nowMs`.
 */
export function shortLinkTimings(nowMs = Date.now()): {
  until: number
  expiration: number
} {
  const until = Math.floor(nowMs / 1000) + SHORT_LINK_TTL_SECONDS
  return {
    until,
    expiration: until + SHORT_LINK_GRACE_SECONDS,
  }
}

/**
 * Whether a stored short link's `until` timestamp has passed. Entries without
 * metadata (or without a finite numeric `until`) stay live until KV evicts them
 * on its own expiration.
 */
export function isShortLinkExpired(
  metadata: unknown,
  nowMs = Date.now(),
): boolean {
  if (!metadata || typeof metadata !== 'object') return false
  const { until } = metadata as ShortLinkMetadata
  if (typeof until !== 'number' || !Number.isFinite(until)) return false
  return Math.floor(nowMs / 1000) >= until
}

/**
 * Plain-language duration for the share dialog, derived from
 * `SHORT_LINK_TTL_DAYS` (e.g. 730 -> "2 years", 365 -> "1 year").
 */
export function formatShortLinkLifetime(days = SHORT_LINK_TTL_DAYS): string {
  if (days >= 365 && days % 365 === 0) {
    const years = days / 365
    return years === 1 ? '1 year' : `${years} years`
  }
  return days === 1 ? '1 day' : `${days} days`
}

/** Visitor-facing error message for a non-OK `/api/shorten/:id` response. */
export function shortLinkFetchError(status: number): string {
  return status === 410
    ? SHORT_LINK_EXPIRED_MESSAGE
    : SHORT_LINK_NOT_FOUND_MESSAGE
}
