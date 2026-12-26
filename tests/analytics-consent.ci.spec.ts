/**
 * Ask before analytics starts, in the app's production build
 * (docs/specs/analytics-consent.ears.md). The build carries a made-up id
 * (packages/app `e2e:serve`), every request to Google's tag and analytics
 * addresses is counted and aborted, so none leaves the machine, and the
 * country lookup is answered here. The browser's clock decides who is asked.
 *
 * The app keeps analytics off on localhost, so these visits go to the same
 * server by another loopback address, 127.0.0.2, which every other spec
 * leaves alone.
 */
import { dismissWelcomeIfPresent, expect, test } from './helpers'
import type { BrowserContext, Page } from '@playwright/test'

const ID = 'G-E2E0TEST00'
const TAG = `https://www.googletagmanager.com/gtag/js?id=${ID}`
const QUESTION =
  'Can we count your visits with Google Analytics? It sets cookies.'

/** Google's tag and analytics addresses. Fonts are another matter. */
const GOOGLE_ANALYTICS =
  /(^|\.)(googletagmanager\.com|google-analytics\.com|analytics\.google\.com|doubleclick\.net)$/

/** The same server as baseURL, by an address the app counts from. */
function appUrl(baseURL: string | undefined): string {
  const url = new URL(baseURL ?? 'https://localhost:4273')
  url.hostname = '127.0.0.2'
  return url.href
}

/** Counts and aborts every request to Google's analytics addresses. */
async function watchGoogle(context: BrowserContext): Promise<string[]> {
  const asked: string[] = []
  await context.route(
    (url) => GOOGLE_ANALYTICS.test(url.hostname),
    (route) => {
      asked.push(route.request().url())
      return route.abort()
    },
  )
  return asked
}

/** Answers the country lookup with `code`, a moment late, as a network does. */
async function country(context: BrowserContext, code: string): Promise<void> {
  await context.route('**/cdn-cgi/trace', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600))
    await route.fulfill({
      contentType: 'text/plain',
      body: `fl=1\nh=127.0.0.2\nip=203.0.113.7\nloc=${code}\n`,
    })
  })
}

/** Google's own cookies, set by an earlier visit, as the tag would. */
async function oldGoogleCookies(context: BrowserContext, url: string) {
  await context.addCookies([
    { name: '_ga', value: 'GA1.1.123456789.1700000000', url },
    { name: '_ga_E2E0TEST00', value: 'GS1.1.1700000000.1.0.1700000000', url },
  ])
}

async function cookieNames(context: BrowserContext, url: string) {
  return (await context.cookies(url)).map((cookie) => cookie.name).sort()
}

/** The workspace is up: by then the app has asked for its app_init event.
 *  The welcome screen shows on a first visit only. */
async function appIsUp(page: Page, welcomeWait = 12_000): Promise<void> {
  await dismissWelcomeIfPresent(page, welcomeWait)
  await page.waitForFunction(() => 'webmcp' in window, undefined, {
    timeout: 30_000,
  })
}

/** What the page handed the tag: event names, in order. */
async function sentEvents(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const layer = (window as unknown as { dataLayer?: ArrayLike<unknown>[] })
      .dataLayer
    return (layer ?? [])
      .map((entry) => Array.from(entry))
      .filter((command) => command[0] === 'event')
      .map((command) => String(command[1]))
  })
}

async function googleOnThePage(page: Page) {
  return page.evaluate(() => ({
    dataLayer: 'dataLayer' in window,
    gtag: 'gtag' in window,
    scripts: document.querySelectorAll('script[src*="googletagmanager"]')
      .length,
  }))
}

test.describe('the question on a phone held sideways, in the desktop layout', () => {
  test.use({
    timezoneId: 'Europe/Berlin',
    viewport: { width: 852, height: 393 },
    isMobile: true,
    hasTouch: true,
  })

  test('leaves the bottom bar clear of the floating buttons', async ({
    page,
    context,
    baseURL,
  }) => {
    await watchGoogle(context)
    await page.addInitScript(() => {
      // Without WebGPU: this is about the layout, not the picture.
      Object.defineProperty(Navigator.prototype, 'gpu', {
        get: () => undefined,
      })
      localStorage.setItem('chaos-master-welcome-dismissed', 'true')
      localStorage.setItem(
        'chaos-master-chaos-touch-layout-pref',
        JSON.stringify('desktop'),
      )
    })
    await page.goto(appUrl(baseURL), { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('region', { name: 'Analytics' })).toBeVisible()

    // The timeline took its share of the window, not of the page above the
    // question, and pushed the bar up under the buttons.
    await page.getByRole('button', { name: 'Audio', exact: true }).tap()
    await page.getByRole('menuitem', { name: 'Audio Reactive…' }).tap()
    await expect(
      page.getByRole('button', { name: 'Close audio reactive panel' }),
    ).toBeVisible()
  })
})

test.describe('a visitor the app asks', () => {
  test.use({ timezoneId: 'Europe/Berlin' })

  test('no Google Analytics before a yes, after a no, or the next time', async ({
    page,
    context,
    baseURL,
  }) => {
    // Two visits of the full app on a software adapter.
    test.slow()
    const url = appUrl(baseURL)
    const asked = await watchGoogle(context)
    await oldGoogleCookies(context, url)

    await page.goto(url, { waitUntil: 'domcontentloaded' })
    const bar = page.getByRole('region', { name: 'Analytics' })
    await expect(bar).toContainText(QUESTION)
    await appIsUp(page)

    expect(asked).toEqual([])
    expect(await googleOnThePage(page)).toEqual({
      dataLayer: false,
      gtag: false,
      scripts: 0,
    })
    // Asking removes what an earlier visit left.
    expect(await cookieNames(context, url)).toEqual([])

    await bar.getByRole('button', { name: 'No' }).click()
    await expect(bar).toHaveCount(0)
    expect(await cookieNames(context, url)).toEqual(['la_analytics'])
    const answer = (await context.cookies(url))[0]
    expect(answer?.value).toBe('v1-no')

    await page.reload({ waitUntil: 'domcontentloaded' })
    await appIsUp(page, 1000)
    await expect(page.getByRole('region', { name: 'Analytics' })).toHaveCount(0)
    expect(asked).toEqual([])
    expect(await googleOnThePage(page)).toEqual({
      dataLayer: false,
      gtag: false,
      scripts: 0,
    })
  })

  test('a yes loads the tag once, without what was asked for before it', async ({
    page,
    context,
    baseURL,
  }) => {
    // One visit of the full app on a software adapter.
    test.slow()
    const url = appUrl(baseURL)
    const asked = await watchGoogle(context)

    await page.goto(url, { waitUntil: 'domcontentloaded' })
    const bar = page.getByRole('region', { name: 'Analytics' })
    await expect(bar).toBeVisible()
    // app_init is asked for here, before the answer.
    await appIsUp(page)
    expect(asked).toEqual([])

    await bar.getByRole('button', { name: 'Yes' }).click()
    await expect(bar).toHaveCount(0)
    await expect.poll(() => asked).toEqual([TAG])
    expect(await sentEvents(page)).toEqual(['page_view'])
    expect((await context.cookies(url)).map((c) => c.value)).toEqual(['v1-yes'])
  })
})

test.describe('a visitor the app does not ask', () => {
  test.use({ timezoneId: 'America/New_York' })

  test('is counted as before, with no question, app_init included', async ({
    page,
    context,
    baseURL,
  }) => {
    // One visit of the full app on a software adapter.
    test.slow()
    const url = appUrl(baseURL)
    const asked = await watchGoogle(context)
    await country(context, 'US')

    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await appIsUp(page)
    await expect.poll(() => asked).toEqual([TAG])
    await expect.poll(() => sentEvents(page)).toContain('app_init')
    expect((await sentEvents(page))[0]).toBe('page_view')
    await expect(page.getByRole('region', { name: 'Analytics' })).toHaveCount(0)
    expect(await cookieNames(context, url)).toEqual([])
  })

  test('is asked when the clock is outside but the country is inside', async ({
    page,
    context,
    baseURL,
  }) => {
    // One visit of the full app on a software adapter.
    test.slow()
    const url = appUrl(baseURL)
    const asked = await watchGoogle(context)
    await country(context, 'DE')

    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('region', { name: 'Analytics' })).toBeVisible()
    await appIsUp(page)
    expect(asked).toEqual([])
    expect(await googleOnThePage(page)).toEqual({
      dataLayer: false,
      gtag: false,
      scripts: 0,
    })
  })
})
