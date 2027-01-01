// An animated tile plays its loop under a mouse and opens at the first tap of
// a finger. Newer WebKit sends no click for a tap that changes what is under
// it, so a preview that starts under the finger takes the tap for itself
// (seen in Playwright 1.66's WebKit 27.2; the one of 1.60, which runs here,
// still clicks). So the finger test also holds that no preview starts.
// Playwright's WebKit is not an iPhone, and has no WebGPU.
import { expect, test } from './helpers'
import { dialogWith, openDialogs, openWorkspace } from './workspaceNet'
import type { Page } from '@playwright/test'

// The first tile of the list: the mouse leaves it without crossing another one.
const ANIMATION = 'Silk Current Gnarl'

/** The tile, once the gallery has come to rest on it. */
async function animatedTile(page: Page) {
  const dialog = await dialogWith(page, '2D Animation Examples')
  const tile = dialog
    .locator('h2', { hasText: '2D Animation Examples' })
    .locator('..')
    .getByRole('button', { name: ANIMATION })
    .first()
  await tile.scrollIntoViewIfNeeded()
  // No preview starts while the list still scrolls.
  await page.waitForTimeout(1000)
  return tile
}

const PREVIEW = '[class*="live-preview-layer"]'
const playing = (page: Page) => openDialogs(page).locator(PREVIEW)

/** Counts the previews that start from now on, however short they last. */
const countPreviews = (page: Page) =>
  page.evaluate((selector) => {
    const counter = { started: 0 }
    new MutationObserver((changes) => {
      for (const node of changes.flatMap((c) => [...c.addedNodes])) {
        if (!(node instanceof Element)) continue
        if (node.matches(selector) || node.querySelector(selector)) {
          counter.started++
        }
      }
    }).observe(document.body, { childList: true, subtree: true })
    Object.assign(window, { previews: counter })
  }, PREVIEW)
const previewsStarted = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { previews: { started: number } }).previews.started,
  )

test.describe('with a finger', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })

  test('an animated tile opens at the first tap', async ({ page }) => {
    await openWorkspace(page, { touch: true })
    await page.getByRole('button', { name: 'Gallery', exact: true }).tap()
    const tile = await animatedTile(page)
    await countPreviews(page)
    await tile.tap()
    await expect(openDialogs(page)).toHaveCount(0)
    await expect(page.getByText('Animation loaded:')).toBeVisible()
    expect(await previewsStarted(page)).toBe(0)
  })
})

test('a mouse plays the loop while it is over the tile, and one click opens it', async ({
  page,
}) => {
  await openWorkspace(page)
  await page.getByRole('button', { name: 'Load Flame' }).first().click()
  const tile = await animatedTile(page)
  await countPreviews(page)
  await tile.hover()
  await expect(playing(page)).toHaveCount(1)
  expect(await previewsStarted(page)).toBe(1)
  // As a hand moves it. WebKit reports no leave for a mouse that jumps away in
  // the moment the preview comes up under it.
  await page.waitForTimeout(300)
  await page.mouse.move(2, 2, { steps: 5 })
  await expect(playing(page)).toHaveCount(0)

  await tile.click()
  await expect(openDialogs(page)).toHaveCount(0)
  await expect(page.getByText('Animation loaded:')).toBeVisible()
})
