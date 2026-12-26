/**
 * Ask before analytics starts, on the landing page's build
 * (docs/specs/analytics-consent.ears.md). CI builds packages/landing with a
 * made-up id (.github/workflows/node.js.yml); this spec serves that dist/ at
 * a made-up address, answers the country lookup, and counts and aborts every
 * request to Google's tag and analytics addresses, so none leaves the
 * machine. Every other outside request is aborted too: the fonts and the
 * app's links are not what this checks.
 *
 * Run it locally after the same build:
 *   PUBLIC_GA_ID=G-E2E0TEST00 pnpm --filter @chaos-master/landing run build
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from './helpers'
import type { BrowserContext, Page, Route } from '@playwright/test'

const ID = 'G-E2E0TEST00'
const TAG = `https://www.googletagmanager.com/gtag/js?id=${ID}`
const HOST = 'about.lumen-landing.test'
const ORIGIN = `https://${HOST}`
const DIST = fileURLToPath(new URL('../packages/landing/dist', import.meta.url))

const GOOGLE_ANALYTICS =
  /(^|\.)(googletagmanager\.com|google-analytics\.com|analytics\.google\.com|doubleclick\.net)$/

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.json': 'application/json',
  '.txt': 'text/plain',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
}

/** The file of dist/ a path names, directory pages included. */
function distFile(pathname: string): string | undefined {
  const inside = normalize(join(DIST, decodeURIComponent(pathname)))
  if (!inside.startsWith(DIST)) return undefined
  for (const candidate of [inside, join(inside, 'index.html')]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
  }
  return undefined
}

async function serveDist(route: Route, url: URL): Promise<void> {
  if (url.pathname === '/cdn-cgi/trace') {
    // The lookup a visitor outside by the clock makes; this one is outside.
    await route.fulfill({
      contentType: 'text/plain',
      body: 'fl=1\nip=203.0.113.7\nloc=US\n',
    })
    return
  }
  const file = distFile(url.pathname)
  if (!file) {
    await route.fulfill({ status: 404, body: 'not in dist' })
    return
  }
  await route.fulfill({
    contentType: TYPES[extname(file)] ?? 'application/octet-stream',
    body: readFileSync(file),
  })
}

/** The landing build at ORIGIN; Google counted and aborted; the rest off. */
async function landing(context: BrowserContext): Promise<string[]> {
  const asked: string[] = []
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.hostname === HOST) return serveDist(route, url)
    if (GOOGLE_ANALYTICS.test(url.hostname)) asked.push(url.href)
    return route.abort()
  })
  return asked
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

// A missing build fails rather than skips: a skip would report green.
test.beforeAll(() => {
  if (!existsSync(join(DIST, 'index.html'))) {
    throw new Error(
      `No landing build at ${DIST}. Build it with PUBLIC_GA_ID=${ID} first.`,
    )
  }
})

test.describe('the landing page asks a visitor in the regions', () => {
  test.use({ timezoneId: 'Europe/Paris' })

  test('no Google Analytics before a yes, after a no, or the next time', async ({
    page,
    context,
  }) => {
    const asked = await landing(context)
    await context.addCookies([
      { name: '_ga', value: 'GA1.1.123456789.1700000000', url: ORIGIN },
    ])

    await page.goto(`${ORIGIN}/`, { waitUntil: 'load' })
    const bar = page.getByRole('region', { name: 'Analytics' })
    await expect(bar).toBeVisible()
    await expect(
      bar.getByRole('link', { name: 'Privacy notice' }),
    ).toHaveAttribute('href', '/privacy/')
    expect(asked).toEqual([])
    expect(await googleOnThePage(page)).toEqual({
      dataLayer: false,
      gtag: false,
      scripts: 0,
    })
    expect((await context.cookies(ORIGIN)).map((c) => c.name)).toEqual([])

    await bar.getByRole('button', { name: 'No' }).click()
    await expect(bar).toBeHidden()
    expect((await context.cookies(ORIGIN)).map((c) => c.value)).toEqual([
      'v1-no',
    ])
    const footerSwitch = page.getByRole('switch', { name: 'Analytics' })
    await expect(footerSwitch).toHaveAttribute('aria-checked', 'false')

    await page.reload({ waitUntil: 'load' })
    await expect(page.getByRole('switch', { name: 'Analytics' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Analytics' })).toBeHidden()
    expect(asked).toEqual([])
    expect(await googleOnThePage(page)).toEqual({
      dataLayer: false,
      gtag: false,
      scripts: 0,
    })
  })

  test('a yes loads the tag once; the footer takes it back', async ({
    page,
    context,
  }) => {
    const asked = await landing(context)
    await page.goto(`${ORIGIN}/`, { waitUntil: 'load' })
    const bar = page.getByRole('region', { name: 'Analytics' })
    await bar.getByRole('button', { name: 'Yes' }).click()
    await expect(bar).toBeHidden()
    await expect.poll(() => asked).toEqual([TAG])

    const footerSwitch = page.getByRole('switch', { name: 'Analytics' })
    await expect(footerSwitch).toHaveAttribute('aria-checked', 'true')
    await footerSwitch.click()
    await expect(footerSwitch).toHaveAttribute('aria-checked', 'false')
    expect(
      await page.evaluate(
        (id) =>
          (window as unknown as Record<string, unknown>)[`ga-disable-${id}`],
        ID,
      ),
    ).toBe(true)
    expect((await context.cookies(ORIGIN)).map((c) => c.value)).toEqual([
      'v1-no',
    ])
    expect(asked).toEqual([TAG])
  })
})

test.describe('the landing page drops what came before the yes', () => {
  test.use({ timezoneId: 'Europe/Paris' })

  test('a launch click before the yes is never sent, one after it is', async ({
    page,
    context,
  }) => {
    const asked = await landing(context)
    await page.goto(`${ORIGIN}/`, { waitUntil: 'load' })
    // The links lead away from the page; the clicks are what is checked.
    await page.evaluate(() => {
      document.addEventListener('click', (event) => {
        event.preventDefault()
      })
    })
    const launch = page.getByRole('link', { name: 'Launch app' }).first()
    await launch.click()

    const bar = page.getByRole('region', { name: 'Analytics' })
    await bar.getByRole('button', { name: 'Yes' }).click()
    await expect.poll(() => asked).toEqual([TAG])
    expect(await sentEvents(page)).toEqual([])

    await launch.click()
    expect(await sentEvents(page)).toEqual(['click_launch_app'])
  })
})

test.describe('the landing page does not ask a visitor outside', () => {
  test.use({ timezoneId: 'America/Chicago' })

  test('counts as before, with no question', async ({ page, context }) => {
    const asked = await landing(context)
    await page.goto(`${ORIGIN}/`, { waitUntil: 'load' })
    await expect.poll(() => asked).toEqual([TAG])
    await expect(page.getByRole('region', { name: 'Analytics' })).toBeHidden()
    await expect(
      page.getByRole('switch', { name: 'Analytics' }),
    ).toHaveAttribute('aria-checked', 'true')
  })
})
