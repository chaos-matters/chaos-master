// Pins the shared short-link lifetime constants, KV timings, expiry check,
// duration phrasing, and HTTP error messages.
import { describe, expect, it } from 'vitest'
import { formatShortLinkLifetime, isShortLinkExpired, SHORT_LINK_EXPIRED_MESSAGE, SHORT_LINK_GRACE_DAYS, SHORT_LINK_GRACE_SECONDS, SHORT_LINK_NOT_FOUND_MESSAGE, SHORT_LINK_STORE_TTL_SECONDS, SHORT_LINK_TTL_DAYS, SHORT_LINK_TTL_SECONDS, shortLinkFetchError, shortLinkTimings, } from './shortLink'

describe('shortLink', () => {
  it('uses 730 days for visitors and 90 more days in the store', () => {
    expect(SHORT_LINK_TTL_DAYS).toBe(730)
    expect(SHORT_LINK_GRACE_DAYS).toBe(90)
    expect(SHORT_LINK_TTL_SECONDS).toBe(730 * 86400)
    expect(SHORT_LINK_GRACE_SECONDS).toBe(90 * 86400)
    expect(SHORT_LINK_STORE_TTL_SECONDS).toBe((730 + 90) * 86400)
  })

  it('computes until and store expiration in Unix seconds', () => {
    const nowSec = 1_798_378_200
    expect(shortLinkTimings(nowSec * 1000 + 999)).toEqual({
      until: nowSec + 730 * 86400,
      expiration: nowSec + (730 + 90) * 86400,
    })
  })

  it('detects expired metadata and treats missing or malformed metadata as live', () => {
    const nowSec = 1_800_000_000
    const nowMs = nowSec * 1000
    expect(isShortLinkExpired({ until: nowSec + 1 }, nowMs)).toBe(false)
    expect(isShortLinkExpired({ until: nowSec }, nowMs)).toBe(true)
    expect(isShortLinkExpired({ until: nowSec - 1 }, nowMs)).toBe(true)
    expect(isShortLinkExpired({ until: 0 }, nowMs)).toBe(true)
    expect(isShortLinkExpired(null, nowMs)).toBe(false)
    expect(isShortLinkExpired(undefined, nowMs)).toBe(false)
    expect(isShortLinkExpired({}, nowMs)).toBe(false)
    expect(isShortLinkExpired({ until: '2026-01-01' }, nowMs)).toBe(false)
    expect(isShortLinkExpired({ until: Number.NaN }, nowMs)).toBe(false)
  })

  it('formats the visitor lifetime in plain words', () => {
    expect(formatShortLinkLifetime()).toBe('2 years')
    expect(formatShortLinkLifetime(365)).toBe('1 year')
    expect(formatShortLinkLifetime(60)).toBe('60 days')
    expect(formatShortLinkLifetime(1)).toBe('1 day')
  })

  it('maps 410 to the expired message and other statuses to the not-found message', () => {
    expect(shortLinkFetchError(410)).toBe(SHORT_LINK_EXPIRED_MESSAGE)
    expect(shortLinkFetchError(410)).toBe('This short link has expired.')
    expect(shortLinkFetchError(404)).toBe(SHORT_LINK_NOT_FOUND_MESSAGE)
    expect(shortLinkFetchError(500)).toBe(SHORT_LINK_NOT_FOUND_MESSAGE)
  })
})
