// The cookie that keeps a visitor's answer: which name and domain each host
// writes, what it holds, and how Google's own cookies are found and removed.
import { describe, expect, it } from 'vitest'
import { ANSWER_MAX_AGE_SECONDS, answerCookie, answerCookieSpot, cookieDomains, expiredCookies, googleCookieNames, readAnswer, } from './answerCookie'

const LIVE = { name: 'la_analytics', domain: 'lumenapeiron.com' }
const DEV = { name: 'la_analytics_dev', domain: 'dev.lumenapeiron.com' }
const HOST_ONLY = { name: 'la_analytics', domain: null }

describe('answerCookieSpot', () => {
  it('shares one cookie between the two live sites', () => {
    expect(answerCookieSpot('lumenapeiron.com')).toEqual(LIVE)
    expect(answerCookieSpot('about.lumenapeiron.com')).toEqual(LIVE)
  })

  it('gives the two dev sites a cookie of their own name and domain', () => {
    expect(answerCookieSpot('dev.lumenapeiron.com')).toEqual(DEV)
    expect(answerCookieSpot('about.dev.lumenapeiron.com')).toEqual(DEV)
  })

  it('reads a host in any case and with its trailing dot', () => {
    expect(answerCookieSpot('About.LumenApeiron.com.')).toEqual(LIVE)
  })

  it('keeps the cookie to the host everywhere else', () => {
    for (const host of [
      'www.lumenapeiron.com',
      'preview-12.example.workers.dev',
      'chaos-master-pr-7.deno.net',
      'old-address.example',
      'localhost',
      '127.0.0.2',
    ]) {
      expect(answerCookieSpot(host), host).toEqual(HOST_ONLY)
    }
  })

  it('does not take a look-alike host for ours', () => {
    expect(answerCookieSpot('notlumenapeiron.com')).toEqual(HOST_ONLY)
    expect(answerCookieSpot('lumenapeiron.com.example')).toEqual(HOST_ONLY)
  })
})

describe('answerCookie', () => {
  it('holds the answer and its version, for about six months', () => {
    expect(ANSWER_MAX_AGE_SECONDS).toBe(182 * 24 * 60 * 60)
    expect(answerCookie('yes', 'about.lumenapeiron.com')).toBe(
      'la_analytics=v1-yes; Max-Age=15724800; Path=/; Domain=lumenapeiron.com; SameSite=Lax; Secure',
    )
    expect(answerCookie('no', 'dev.lumenapeiron.com')).toBe(
      'la_analytics_dev=v1-no; Max-Age=15724800; Path=/; Domain=dev.lumenapeiron.com; SameSite=Lax; Secure',
    )
  })

  it('names no domain on any other host', () => {
    expect(answerCookie('no', 'preview-12.example.workers.dev')).toBe(
      'la_analytics=v1-no; Max-Age=15724800; Path=/; SameSite=Lax; Secure',
    )
  })
})

describe('readAnswer', () => {
  it('reads a yes and a no among other cookies', () => {
    expect(
      readAnswer('a=1; la_analytics=v1-yes; b=2', 'lumenapeiron.com'),
    ).toBe('yes')
    expect(readAnswer('la_analytics=v1-no', 'about.lumenapeiron.com')).toBe(
      'no',
    )
  })

  it('never counts the live answer on a dev site', () => {
    expect(readAnswer('la_analytics=v1-yes', 'dev.lumenapeiron.com')).toBeNull()
    expect(
      readAnswer(
        'la_analytics=v1-yes; la_analytics_dev=v1-no',
        'about.dev.lumenapeiron.com',
      ),
    ).toBe('no')
  })

  it('treats another version or a broken value as no answer', () => {
    expect(readAnswer('la_analytics=v0-yes', 'lumenapeiron.com')).toBeNull()
    expect(readAnswer('la_analytics=v2-no', 'lumenapeiron.com')).toBeNull()
    expect(readAnswer('la_analytics=yes', 'lumenapeiron.com')).toBeNull()
    expect(readAnswer('la_analytics=', 'lumenapeiron.com')).toBeNull()
    expect(readAnswer('', 'lumenapeiron.com')).toBeNull()
  })

  it('takes the first readable copy when a host holds two', () => {
    expect(
      readAnswer('la_analytics=broken; la_analytics=v1-no', 'localhost'),
    ).toBe('no')
  })
})

describe("Google's cookies", () => {
  it('finds the analytics cookies and nothing else', () => {
    expect(
      googleCookieNames(
        '_ga=GA1.1.1111.2222; _ga_TEST00=GS1.1.x; _gid=GA1.1.3; _gat=1; _gat_gtag_TEST=1; la_analytics=v1-no; _gallery=1; theme=dark',
      ),
    ).toEqual(['_ga', '_ga_TEST00', '_gid', '_gat', '_gat_gtag_TEST'])
    expect(googleCookieNames('')).toEqual([])
  })

  it('tries the host and every parent short of the top-level domain', () => {
    expect(cookieDomains('about.dev.lumenapeiron.com')).toEqual([
      '',
      'about.dev.lumenapeiron.com',
      'dev.lumenapeiron.com',
      'lumenapeiron.com',
    ])
    expect(cookieDomains('lumenapeiron.com')).toEqual(['', 'lumenapeiron.com'])
  })

  it('tries only the host itself on a name with no dots or an address', () => {
    expect(cookieDomains('localhost')).toEqual([''])
    expect(cookieDomains('127.0.0.2')).toEqual([''])
    expect(cookieDomains('[::1]')).toEqual([''])
  })

  it('writes one expired copy per domain', () => {
    expect(expiredCookies('_ga', 'about.lumenapeiron.com')).toEqual([
      '_ga=; Max-Age=0; Path=/',
      '_ga=; Max-Age=0; Path=/; Domain=about.lumenapeiron.com',
      '_ga=; Max-Age=0; Path=/; Domain=lumenapeiron.com',
    ])
  })
})
