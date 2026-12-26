/**
 * The app's wiring of the analytics runtime (lib/analytics/analytics.ts) on
 * the real page: which builds and hosts have analytics at all, the question
 * opened for a visitor who is asked, the app's own page view, and the held
 * app_init of a visitor outside the regions. The id is made up.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as TelemetryModule from './telemetry'

const ID = 'G-E2E0TEST00'

const BAR = '@/components/AnalyticsBar/mountAnalyticsBar'
const { mount, barModule } = vi.hoisted(() => {
  const mount = { calls: 0 }
  const barModule = () => ({
    mountAnalyticsBar: () => {
      mount.calls += 1
    },
  })
  return { mount, barModule }
})
vi.mock('@/components/AnalyticsBar/mountAnalyticsBar', barModule)

type Telemetry = typeof TelemetryModule

interface Page {
  dataLayer?: ArrayLike<unknown>[]
  gtag?: unknown
  happyDOM?: { setURL: (url: string) => void }
}

const page = window as unknown as Page

function goTo(url: string) {
  page.happyDOM?.setURL(url)
}

function clock(timeZone: string) {
  const real = new Intl.DateTimeFormat().resolvedOptions()
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
    ...real,
    timeZone,
  })
}

async function load(env: Record<string, string>): Promise<Telemetry> {
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value)
  vi.resetModules()
  return import('./telemetry')
}

function tags(): string[] {
  return [
    ...document.querySelectorAll<HTMLScriptElement>(
      'script[src*="googletagmanager"]',
    ),
  ].map((script) => script.src)
}

function commands(): unknown[][] {
  return (page.dataLayer ?? []).map((entry) => Array.from(entry))
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('the app’s analytics', () => {
  beforeEach(() => {
    mount.calls = 0
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    for (const script of document.querySelectorAll('script')) script.remove()
    delete page.dataLayer
    delete page.gtag
    for (const pair of document.cookie.split(';')) {
      const name = pair.split('=')[0]?.trim()
      if (name) document.cookie = `${name}=; Max-Age=0; Path=/`
    }
    goTo('http://localhost:3000/')
  })

  it('has none on a build without an id', async () => {
    goTo('https://lumenapeiron.com/')
    clock('Europe/Berlin')
    const telemetry = await load({ VITE_GA_ID: '' })
    telemetry.initTelemetry()
    expect(telemetry.analyticsStatus()).toBe('off')
    expect(mount.calls).toBe(0)
  })

  it('has none on localhost with an id', async () => {
    clock('Europe/Berlin')
    const telemetry = await load({ VITE_GA_ID: ID })
    telemetry.initTelemetry()
    expect(telemetry.analyticsStatus()).toBe('off')
    expect(tags()).toEqual([])
  })

  it('asks a clock inside the regions, and loads nothing before a yes', async () => {
    goTo('https://lumenapeiron.com/?s=abc123')
    clock('Europe/Zagreb')
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const telemetry = await load({ VITE_GA_ID: ID })
    telemetry.initTelemetry()
    telemetry.trackAppInit(true)
    await settled()

    expect(telemetry.analyticsStatus()).toBe('asking')
    expect(mount.calls).toBe(1)
    expect(fetch).not.toHaveBeenCalled()
    expect(tags()).toEqual([])
    expect(page.dataLayer).toBeUndefined()

    telemetry.answerAnalytics('yes')
    expect(tags()).toEqual([
      `https://www.googletagmanager.com/gtag/js?id=${ID}`,
    ])
    const sent = commands()
    expect(sent.map((command) => command[1])).toEqual([
      expect.any(Date),
      ID,
      'page_view',
    ])
    // The page, never its query: share links carry tokens there.
    expect(sent[1]?.[2]).toEqual({
      send_page_view: false,
      page_location: 'https://lumenapeiron.com/',
    })
  })

  it('counts a visitor outside without a word, app_init included', async () => {
    goTo('https://lumenapeiron.com/')
    clock('America/New_York')
    const fetch = vi.fn(() =>
      Promise.resolve(new Response('ip=203.0.113.7\nloc=US\n')),
    )
    vi.stubGlobal('fetch', fetch)
    const telemetry = await load({ VITE_GA_ID: ID })
    telemetry.initTelemetry()
    telemetry.trackAppInit(true)
    expect(telemetry.analyticsStatus()).toBe('deciding')
    expect(fetch).toHaveBeenCalledWith('/cdn-cgi/trace', expect.anything())

    await settled()
    await settled()
    expect(telemetry.analyticsStatus()).toBe('counting')
    expect(mount.calls).toBe(0)
    expect(tags()).toHaveLength(1)
    expect(commands().at(-1)).toEqual([
      'event',
      'app_init',
      { webgpu_supported: true },
    ])
  })

  it('asks a visitor outside whose country is inside', async () => {
    goTo('https://lumenapeiron.com/')
    clock('America/New_York')
    vi.stubGlobal('fetch', () =>
      Promise.resolve(new Response('ip=203.0.113.7\nloc=DE\n')),
    )
    const telemetry = await load({ VITE_GA_ID: ID })
    telemetry.initTelemetry()
    telemetry.trackAppInit(true)
    await settled()
    await settled()
    expect(telemetry.analyticsStatus()).toBe('asking')
    expect(mount.calls).toBe(1)
    expect(page.dataLayer).toBeUndefined()
  })

  it('stays usable when the question’s chunk does not load', async () => {
    goTo('https://lumenapeiron.com/')
    clock('Europe/Berlin')
    // A dropped request for the question's chunk.
    vi.doMock(BAR, () => {
      throw new Error('Failed to fetch dynamically imported module')
    })
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    try {
      const telemetry = await load({ VITE_GA_ID: ID })
      telemetry.initTelemetry()
      await settled()
      await settled()
      expect(unhandled).not.toHaveBeenCalled()
      expect(mount.calls).toBe(0)
      expect(telemetry.analyticsStatus()).toBe('asking')
      expect(tags()).toEqual([])

      // Settings answers it all the same.
      telemetry.answerAnalytics('yes')
      expect(telemetry.analyticsStatus()).toBe('counting')
      expect(tags()).toHaveLength(1)
    } finally {
      process.off('unhandledRejection', unhandled)
      vi.doMock(BAR, barModule)
    }
  })

  it('asks on localhost in a preview build, and never touches Google Analytics', async () => {
    clock('Europe/Berlin')
    const telemetry = await load({
      VITE_GA_ID: '',
      VITE_ANALYTICS_PREVIEW: 'true',
    })
    telemetry.initTelemetry()
    await settled()
    expect(telemetry.analyticsStatus()).toBe('asking')
    expect(mount.calls).toBe(1)

    telemetry.answerAnalytics('yes')
    telemetry.trackAppInit(true)
    expect(telemetry.analyticsStatus()).toBe('counting')
    expect(tags()).toEqual([])
    expect(page.dataLayer).toBeUndefined()
    expect(page.gtag).toBeUndefined()
  })
})
