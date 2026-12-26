/**
 * Ask before analytics starts: what the shared runtime does with the page for
 * each answer, clock and country, with a fake page standing in for the
 * browser. The decision itself is packages/core/src/analytics/decision.test.ts.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { browserPage, createAnalytics, HELD_EVENTS_MAX } from './analytics'
import type { AnalyticsGlobal, AnalyticsPage } from './analytics'

const ID = 'G-E2E0TEST00'
const TAG = `https://www.googletagmanager.com/gtag/js?id=${ID}`
const IN = 'Europe/Berlin'
const OUT = 'America/New_York'

interface FakePage extends AnalyticsPage {
  global: AnalyticsGlobal
  cookies: string
  written: string[]
  scripts: string[]
  lookUps: number
  settle: (country: string | null) => void
  fail: () => void
  /** What the browser does on pageshow, on focus and when the tab is shown again. */
  wake: () => void
}

/** One browser's cookies, which every tab of a site reads and writes. */
function cookieJar() {
  const cookies = new Map<string, string>()
  return {
    read: () =>
      [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
    write: (cookie: string) => {
      const [pair = '', ...attributes] = cookie.split(';')
      const at = pair.indexOf('=')
      const name = pair.slice(0, at).trim()
      const expired = attributes.some((a) => a.trim() === 'Max-Age=0')
      if (expired) cookies.delete(name)
      else cookies.set(name, pair.slice(at + 1).trim())
    },
    remove: (name: string) => cookies.delete(name),
  }
}

type Jar = ReturnType<typeof cookieJar>

function fakePage(
  options: {
    timeZone?: string
    cookies?: string
    host?: string
    jar?: Jar
  } = {},
): FakePage {
  let settle: (country: string | null) => void = () => undefined
  let fail: () => void = () => undefined
  let recheck: () => void = () => undefined
  const page: FakePage = {
    hostname: options.host ?? 'lumenapeiron.com',
    global: {},
    cookies: options.cookies ?? '',
    written: [],
    scripts: [],
    lookUps: 0,
    settle: (country) => {
      settle(country)
    },
    fail: () => {
      fail()
    },
    wake: () => {
      recheck()
    },
    watchAnswer: (listener) => {
      recheck = listener
    },
    timeZone: () => options.timeZone ?? IN,
    lookUpCountry: () => {
      page.lookUps += 1
      return new Promise<string | null>((resolve, reject) => {
        settle = resolve
        fail = () => {
          reject(new Error('offline'))
        }
      })
    },
    readCookies: () => options.jar?.read() ?? page.cookies,
    writeCookie: (cookie) => {
      page.written.push(cookie)
      options.jar?.write(cookie)
    },
    addScript: (src) => {
      page.scripts.push(src)
    },
  }
  return page
}

/** The commands on the data layer, as plain arrays. */
function commands(page: FakePage): unknown[][] {
  return (page.global.dataLayer ?? []).map((entry) =>
    Array.from(entry as ArrayLike<unknown>),
  )
}

function eventNames(page: FakePage): unknown[] {
  return commands(page)
    .filter((command) => command[0] === 'event')
    .map((command) => command[1])
}

function analyticsOn(page: FakePage, preview = false) {
  return createAnalytics(
    {
      measurementId: preview ? '' : ID,
      configure: (gtag, id) => {
        gtag('js', 'now')
        gtag('config', id, { send_page_view: false })
        gtag('event', 'page_view')
      },
    },
    page,
  )
}

/** Lets a settled look-up reach the runtime. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('a clock inside the regions', () => {
  it('asks without a look-up and loads no Google Analytics', () => {
    const page = fakePage()
    const analytics = analyticsOn(page)
    analytics.start()
    analytics.track('app_init')
    expect(analytics.status()).toBe('asking')
    expect(page.lookUps).toBe(0)
    expect(page.scripts).toEqual([])
    expect(page.global.dataLayer).toBeUndefined()
    expect(page.global.gtag).toBeUndefined()
  })

  it('loads the tag once on a yes and never sends what was asked for before', () => {
    const page = fakePage()
    const analytics = analyticsOn(page)
    analytics.start()
    analytics.track('app_init')
    analytics.answer('yes')
    analytics.track('flame_shortened')
    expect(analytics.status()).toBe('counting')
    expect(page.scripts).toEqual([TAG])
    expect(eventNames(page)).toEqual(['page_view', 'flame_shortened'])
    expect(page.written).toContain(
      'la_analytics=v1-yes; Max-Age=15724800; Path=/; Domain=lumenapeiron.com; SameSite=Lax; Secure',
    )
  })

  it('keeps everything off after a no and stores it', () => {
    const page = fakePage()
    const analytics = analyticsOn(page)
    analytics.start()
    analytics.answer('no')
    analytics.track('app_init')
    expect(analytics.status()).toBe('declined')
    expect(page.scripts).toEqual([])
    expect(page.global.dataLayer).toBeUndefined()
    expect(page.written).toContain(
      'la_analytics=v1-no; Max-Age=15724800; Path=/; Domain=lumenapeiron.com; SameSite=Lax; Secure',
    )
  })

  it('removes Google’s cookies from earlier visits when it asks', () => {
    const page = fakePage({
      host: 'about.lumenapeiron.com',
      cookies: '_ga=GA1.1.1111.2222; _ga_TEST00=GS1.1.x; theme=dark',
    })
    analyticsOn(page).start()
    expect(page.written).toEqual([
      '_ga=; Max-Age=0; Path=/',
      '_ga=; Max-Age=0; Path=/; Domain=about.lumenapeiron.com',
      '_ga=; Max-Age=0; Path=/; Domain=lumenapeiron.com',
      '_ga_TEST00=; Max-Age=0; Path=/',
      '_ga_TEST00=; Max-Age=0; Path=/; Domain=about.lumenapeiron.com',
      '_ga_TEST00=; Max-Age=0; Path=/; Domain=lumenapeiron.com',
    ])
  })
})

describe('a clock outside the regions', () => {
  it('holds the events while the country is looked up, then sends them', async () => {
    const page = fakePage({ timeZone: OUT })
    const analytics = analyticsOn(page)
    analytics.start()
    analytics.track('app_init', { webgpu_supported: true })
    expect(analytics.status()).toBe('deciding')
    expect(page.lookUps).toBe(1)
    expect(page.scripts).toEqual([])
    expect(page.global.dataLayer).toBeUndefined()

    page.settle('US')
    await settled()
    expect(analytics.status()).toBe('counting')
    expect(page.scripts).toEqual([TAG])
    expect(commands(page).map((command) => command[0])).toEqual([
      'js',
      'config',
      'event',
      'event',
    ])
    expect(commands(page)[3]).toEqual([
      'event',
      'app_init',
      { webgpu_supported: true },
    ])
    expect(page.written).toEqual([])
  })

  it('asks and drops the held events when the country is inside', async () => {
    const page = fakePage({ timeZone: OUT })
    const analytics = analyticsOn(page)
    analytics.start()
    analytics.track('app_init')
    page.settle('DE')
    await settled()
    expect(analytics.status()).toBe('asking')
    expect(page.global.dataLayer).toBeUndefined()

    analytics.answer('yes')
    expect(eventNames(page)).toEqual(['page_view'])
  })

  it('asks when the look-up fails or gives no country', async () => {
    const failed = fakePage({ timeZone: OUT })
    const one = analyticsOn(failed)
    one.start()
    failed.fail()
    await settled()
    expect(one.status()).toBe('asking')

    const unknown = fakePage({ timeZone: OUT })
    const two = analyticsOn(unknown)
    two.start()
    unknown.settle(null)
    await settled()
    expect(two.status()).toBe('asking')
    expect(failed.scripts).toEqual([])
    expect(unknown.scripts).toEqual([])
  })

  it('leaves Google’s cookies alone when it counts without asking', async () => {
    const page = fakePage({ timeZone: OUT, cookies: '_ga=GA1.1.1111.2222' })
    const analytics = analyticsOn(page)
    analytics.start()
    page.settle('US')
    await settled()
    expect(page.written).toEqual([])
  })

  it('holds no more than a page’s worth of events', async () => {
    const page = fakePage({ timeZone: OUT })
    const analytics = analyticsOn(page)
    analytics.start()
    for (let i = 0; i < HELD_EVENTS_MAX + 10; i++) analytics.track(`e${i}`)
    page.settle('US')
    await settled()
    // The page_view of configure, then the first HELD_EVENTS_MAX.
    expect(eventNames(page)).toHaveLength(HELD_EVENTS_MAX + 1)
    expect(eventNames(page).at(-1)).toBe(`e${HELD_EVENTS_MAX - 1}`)
  })

  it('ignores a country that arrives after the visitor answered', async () => {
    const page = fakePage({ timeZone: OUT })
    const analytics = analyticsOn(page)
    analytics.start()
    analytics.track('app_init')
    analytics.answer('no')
    page.settle('US')
    await settled()
    expect(analytics.status()).toBe('declined')
    expect(page.scripts).toEqual([])
  })
})

describe('a stored answer', () => {
  it('counts on a stored yes without a look-up', () => {
    const page = fakePage({ timeZone: OUT, cookies: 'la_analytics=v1-yes' })
    const analytics = analyticsOn(page)
    analytics.start()
    expect(analytics.status()).toBe('counting')
    expect(page.lookUps).toBe(0)
    expect(page.scripts).toEqual([TAG])
  })

  it('keeps everything off on a stored no and removes Google’s cookies', () => {
    const page = fakePage({ cookies: 'la_analytics=v1-no; _ga=GA1.1.1.2' })
    const analytics = analyticsOn(page)
    analytics.start()
    analytics.track('app_init')
    expect(analytics.status()).toBe('declined')
    expect(page.lookUps).toBe(0)
    expect(page.scripts).toEqual([])
    expect(page.global.dataLayer).toBeUndefined()
    expect(page.written).toContain(
      '_ga=; Max-Age=0; Path=/; Domain=lumenapeiron.com',
    )
  })

  it('reads the dev cookie on a dev site and not the live one', () => {
    const page = fakePage({
      host: 'dev.lumenapeiron.com',
      cookies: 'la_analytics=v1-yes',
    })
    const analytics = analyticsOn(page)
    analytics.start()
    expect(analytics.status()).toBe('asking')
    analytics.answer('no')
    expect(page.written).toContain(
      'la_analytics_dev=v1-no; Max-Age=15724800; Path=/; Domain=dev.lumenapeiron.com; SameSite=Lax; Secure',
    )
  })
})

describe('changing one’s mind', () => {
  it('stops every hit and removes the cookies on a no after counting', async () => {
    const page = fakePage({ timeZone: OUT })
    const analytics = analyticsOn(page)
    analytics.start()
    page.settle('US')
    await settled()
    page.cookies = '_ga=GA1.1.1.2; _ga_TEST00=GS1'
    const before = commands(page).length

    analytics.answer('no')
    analytics.track('flame_shortened')
    expect(analytics.status()).toBe('declined')
    expect(page.global[`ga-disable-${ID}`]).toBe(true)
    expect(commands(page)).toHaveLength(before)
    expect(page.written).toContain('_ga=; Max-Age=0; Path=/')
    expect(page.written).toContain(
      '_ga_TEST00=; Max-Age=0; Path=/; Domain=lumenapeiron.com',
    )
    expect(page.written).toContain(
      'la_analytics=v1-no; Max-Age=15724800; Path=/; Domain=lumenapeiron.com; SameSite=Lax; Secure',
    )
  })

  it('starts at once on a yes after a no, and loads the tag only once', () => {
    const page = fakePage({ cookies: 'la_analytics=v1-no' })
    const analytics = analyticsOn(page)
    analytics.start()
    analytics.answer('yes')
    expect(analytics.status()).toBe('counting')
    expect(page.scripts).toEqual([TAG])

    analytics.answer('no')
    analytics.answer('yes')
    analytics.track('flame_shortened')
    expect(page.scripts).toEqual([TAG])
    expect(page.global[`ga-disable-${ID}`]).toBe(false)
    expect(eventNames(page)).toEqual(['page_view', 'flame_shortened'])
  })

  it('tells its subscribers each change', () => {
    const page = fakePage()
    const analytics = analyticsOn(page)
    const seen = vi.fn()
    const stop = analytics.subscribe(seen)
    analytics.start()
    analytics.answer('yes')
    stop()
    analytics.answer('no')
    expect(seen.mock.calls).toEqual([['asking'], ['counting']])
  })
})

describe('an answer given in another tab', () => {
  it('stops counting here on a no given there', () => {
    const jar = cookieJar()
    const here = fakePage({ jar })
    const there = fakePage({ jar })
    const mine = analyticsOn(here)
    const theirs = analyticsOn(there)
    mine.start()
    theirs.start()
    mine.answer('yes')
    jar.write('_ga=GA1.1.1.2')

    theirs.answer('no')
    here.wake()
    mine.track('flame_shortened')
    expect(mine.status()).toBe('declined')
    expect(here.global[`ga-disable-${ID}`]).toBe(true)
    expect(eventNames(here)).toEqual(['page_view'])
    expect(jar.read()).toBe('la_analytics=v1-no')
  })

  it('starts counting here on a yes there', () => {
    const jar = cookieJar()
    const here = fakePage({ jar })
    const there = fakePage({ jar })
    const mine = analyticsOn(here)
    const theirs = analyticsOn(there)
    mine.start()
    theirs.start()
    mine.answer('no')

    theirs.answer('yes')
    here.wake()
    expect(mine.status()).toBe('counting')
    expect(here.scripts).toEqual([TAG])
    expect(here.global[`ga-disable-${ID}`]).toBe(false)
  })

  it('closes the question here when the visitor answers there', () => {
    const jar = cookieJar()
    const here = fakePage({ jar })
    const there = fakePage({ jar })
    const mine = analyticsOn(here)
    const theirs = analyticsOn(there)
    mine.start()
    theirs.start()
    mine.track('app_init')
    expect(mine.status()).toBe('asking')

    theirs.answer('no')
    here.wake()
    expect(mine.status()).toBe('declined')
    expect(here.scripts).toEqual([])

    theirs.answer('yes')
    here.wake()
    expect(mine.status()).toBe('counting')
    // What was asked for before the answer stays unsent.
    expect(eventNames(here)).toEqual(['page_view'])
  })

  it('takes an answer given while it was still looking the country up', async () => {
    const jar = cookieJar()
    const here = fakePage({ jar, timeZone: OUT })
    const mine = analyticsOn(here)
    mine.start()
    mine.track('app_init')
    jar.write('la_analytics=v1-no')
    here.wake()
    expect(mine.status()).toBe('declined')
    here.settle('US')
    await settled()
    expect(mine.status()).toBe('declined')
    expect(here.scripts).toEqual([])
  })

  it('changes nothing when the cookie is gone, until the next load', () => {
    const jar = cookieJar()
    const here = fakePage({ jar })
    const mine = analyticsOn(here)
    mine.start()
    mine.answer('yes')
    jar.remove('la_analytics')
    here.wake()
    expect(mine.status()).toBe('counting')
    expect(here.global[`ga-disable-${ID}`]).toBe(false)

    const counted = fakePage({ jar, timeZone: OUT })
    const outside = analyticsOn(counted)
    outside.start()
    counted.settle('US')
    return settled().then(() => {
      counted.wake()
      expect(outside.status()).toBe('counting')
    })
  })
})

describe('the real page', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('asks when the country look-up takes longer than 3 seconds', async () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'))
          })
        }),
    )
    const analytics = createAnalytics(
      { measurementId: ID, configure: () => undefined },
      { ...browserPage(), timeZone: () => OUT, readCookies: () => '' },
    )
    analytics.start()
    await vi.advanceTimersByTimeAsync(2999)
    expect(analytics.status()).toBe('deciding')
    await vi.advanceTimersByTimeAsync(1)
    expect(analytics.status()).toBe('asking')
  })

  it('reads the answer again on pageshow, on focus and when the tab is shown', () => {
    const recheck = vi.fn()
    browserPage().watchAnswer(recheck)
    window.dispatchEvent(new Event('pageshow'))
    expect(recheck).toHaveBeenCalledTimes(1)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(document.visibilityState).toBe('visible')
    expect(recheck).toHaveBeenCalledTimes(2)
    window.dispatchEvent(new Event('focus'))
    expect(recheck).toHaveBeenCalledTimes(3)
  })
})

describe('when cookies are blocked', () => {
  it('holds the answer for the page, and asks again next time', () => {
    const page = fakePage()
    page.writeCookie = () => {
      throw new Error('blocked')
    }
    const analytics = analyticsOn(page)
    analytics.start()
    expect(() => {
      analytics.answer('no')
    }).not.toThrow()
    expect(analytics.status()).toBe('declined')

    const next = analyticsOn(fakePage())
    next.start()
    expect(next.status()).toBe('asking')
  })
})

describe('a preview build', () => {
  it('asks and stores the answer, and never touches Google Analytics', () => {
    const page = fakePage()
    const analytics = analyticsOn(page, true)
    analytics.start()
    expect(analytics.status()).toBe('asking')
    analytics.answer('yes')
    analytics.track('app_init')
    expect(analytics.status()).toBe('counting')
    expect(page.scripts).toEqual([])
    expect(page.global).toEqual({})
    expect(page.written).toContain(
      'la_analytics=v1-yes; Max-Age=15724800; Path=/; Domain=lumenapeiron.com; SameSite=Lax; Secure',
    )
  })
})

describe('start', () => {
  it('runs once', () => {
    const page = fakePage({ cookies: 'la_analytics=v1-yes' })
    const analytics = analyticsOn(page)
    analytics.start()
    analytics.start()
    expect(page.scripts).toEqual([TAG])
    expect(eventNames(page)).toEqual(['page_view'])
  })

  it('ignores an answer before it has run', () => {
    const page = fakePage()
    const analytics = analyticsOn(page)
    analytics.answer('yes')
    expect(analytics.status()).toBe('off')
    expect(page.written).toEqual([])
  })
})
