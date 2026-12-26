// Every opener in the desktop layout puts its sidebar panel on screen, whatever
// covered it: another panel, a hidden sidebar, a diff on top, a sidebar slid
// away on a narrow window. Then the panels a phone opens from its tools
// drawer, which switches it to the desktop layout.
import { expect, test } from './helpers'
import { moreButton, openWorkspace, workspaceMenu } from './workspaceNet'
import type { Page } from '@playwright/test'

/**
 * Without WebGPU: the panels are state, not pictures, and the flame gallery's
 * previews are more than the software adapter holds.
 *
 * The sidebar shows one thing at a time, in this order: a diff, the flame
 * gallery (blend, morph, breed, evolve, diff), the Audio Reactive panel, the
 * Sonification panel, and otherwise the editor. Each panel has its own flag,
 * so a flag can stay set under a panel that covers it: closing a panel must
 * show the editor and nothing left over.
 */

const sidebar = (page: Page) => page.locator('[data-tour-target="sidebar"]')
const audioPanel = (page: Page) =>
  page.getByRole('button', { name: 'Close audio reactive panel' })
const sonificationPanel = (page: Page) =>
  page.locator('[data-tour-target="sonification-panel"]')
const gallery = (page: Page, heading = 'Pick Blend Flame') =>
  page.getByText(heading, { exact: true })
const editor = (page: Page) =>
  page.locator('[data-tour-target="randomizer-card"]')
const diffPanel = (page: Page) =>
  page.getByRole('button', { name: '← Back to Editor' })

async function fromMenu(page: Page, menu: string, item: string) {
  await page.getByRole('button', { name: menu, exact: true }).click()
  await page.getByRole('menuitem', { name: item }).click()
}

const audioReactive = (page: Page) => fromMenu(page, 'Audio', 'Audio Reactive…')
const sonification = (page: Page) => fromMenu(page, 'Audio', 'Sonification…')
const pickBlend = (page: Page) =>
  page.getByRole('button', { name: 'Blend...', exact: true }).click()

async function hideSidebar(page: Page) {
  await page.getByTitle('Hide sidebar (F)').first().click()
  await expect(sidebar(page)).toHaveCount(0)
}

/** Genetics, Diff…, then the first example: the diff covers the sidebar. */
async function openDiff(page: Page) {
  await fromMenu(page, 'Genetics', 'Diff…')
  const picker = gallery(page, 'Pick Flame to Compare')
  await expect(picker).toBeVisible()
  await page
    .getByText('Examples', { exact: true })
    .locator('xpath=../..')
    .getByRole('button')
    .first()
    .click()
  await expect(diffPanel(page)).toBeVisible()
  await expect(picker).toHaveCount(0)
}

const animate = (page: Page) =>
  page.locator('[data-tour-target="animation-generator"]').click()
const generator = (page: Page) =>
  page.locator('[data-tour-target="randomizer-generate"]')

test.describe('the sidebar panels', () => {
  test.beforeEach(async ({ page }) => {
    await openWorkspace(page, { gpu: false })
    await expect(editor(page)).toBeVisible()
  })

  test('the Audio menu and Blend take each other’s place', async ({ page }) => {
    await audioReactive(page)
    await expect(audioPanel(page)).toBeVisible()
    await expect(editor(page)).toHaveCount(0)

    await sonification(page)
    await expect(sonificationPanel(page)).toBeVisible()
    await expect(audioPanel(page)).toHaveCount(0)

    await pickBlend(page)
    await expect(gallery(page)).toBeVisible()
    await expect(sonificationPanel(page)).toHaveCount(0)

    await audioReactive(page)
    await expect(audioPanel(page)).toBeVisible()
    await expect(gallery(page)).toHaveCount(0)

    // Nothing else was left set underneath: closing it shows the editor.
    await audioPanel(page).click()
    await expect(editor(page)).toBeVisible()
  })

  test('the Audio menu and Blend bring a hidden sidebar back', async ({
    page,
  }) => {
    await hideSidebar(page)
    await audioReactive(page)
    await expect(audioPanel(page)).toBeVisible()

    await hideSidebar(page)
    await sonification(page)
    await expect(sonificationPanel(page)).toBeVisible()

    await hideSidebar(page)
    await pickBlend(page)
    await expect(gallery(page)).toBeVisible()
    await sidebar(page).getByRole('button', { name: 'Close (Esc)' }).click()
    await expect(editor(page)).toBeVisible()
  })

  test('Animate opens the randomizer over a panel and brings the sidebar back', async ({
    page,
  }) => {
    await audioReactive(page)
    await expect(audioPanel(page)).toBeVisible()
    await hideSidebar(page)

    await animate(page)
    await expect(generator(page)).toBeVisible()
    await expect(audioPanel(page)).toHaveCount(0)
  })

  test('the Audio menu and Blend close a diff', async ({ page }) => {
    await openDiff(page)
    await audioReactive(page)
    await expect(audioPanel(page)).toBeVisible()
    await expect(diffPanel(page)).toHaveCount(0)

    await openDiff(page)
    await pickBlend(page)
    await expect(gallery(page)).toBeVisible()
    await expect(diffPanel(page)).toHaveCount(0)
  })

  test('Animate closes a diff', async ({ page }) => {
    await openDiff(page)
    await animate(page)
    await expect(diffPanel(page)).toHaveCount(0)
    await expect(generator(page)).toBeVisible()
  })
})

test.describe('the sidebar panels on a narrow window', () => {
  test.use({ viewport: { width: 700, height: 900 } })

  test.beforeEach(async ({ page }) => {
    await openWorkspace(page, {
      gpu: false,
      // Below 1025 px a fine pointer gets the tablet layout unless the
      // desktop one is chosen; below 769 px its sidebar slides away.
      init: () => {
        localStorage.setItem(
          'chaos-master-chaos-touch-layout-pref',
          JSON.stringify('desktop'),
        )
      },
    })
    await expect(workspaceMenu(page)).toBeVisible()
    await expect(sidebar(page)).toHaveClass(/sidebarHidden/)
  })

  for (const { opener, open, panel } of [
    { opener: 'Blend', open: pickBlend, panel: gallery },
    {
      opener: 'Morph',
      open: (page: Page) =>
        page.getByRole('button', { name: 'Morph...', exact: true }).click(),
      panel: (page: Page) => gallery(page, 'Pick End Flame'),
    },
    {
      opener: 'Animate',
      open: async (page: Page) => {
        // The timeline, which holds the button, starts closed on this width.
        await page.locator('[data-tour-target="show-timeline"]').click()
        await animate(page)
      },
      panel: generator,
    },
    { opener: 'Audio Reactive', open: audioReactive, panel: audioPanel },
    { opener: 'Sonification', open: sonification, panel: sonificationPanel },
  ]) {
    test(`${opener} slides the sidebar back in`, async ({ page }) => {
      await open(page)
      await expect(sidebar(page)).not.toHaveClass(/sidebarHidden/)
      await expect(panel(page)).toBeInViewport()
    })
  }

  test('the toolbar leaves an open sidebar alone, the canvas slides it away', async ({
    page,
  }) => {
    // Held upright the sidebar covers the whole canvas; sideways, a part.
    await page.setViewportSize({ width: 760, height: 560 })
    await page.getByRole('button', { name: 'Toggle sidebar' }).click()
    await expect(sidebar(page)).not.toHaveClass(/sidebarHidden/)
    await page.getByRole('button', { name: 'Audio', exact: true }).click()
    await expect(sidebar(page)).not.toHaveClass(/sidebarHidden/)
    await page.keyboard.press('Escape')

    await page
      .locator('[data-tour-target="canvas"]')
      .click({ position: { x: 700, y: 120 } })
    await expect(sidebar(page)).toHaveClass(/sidebarHidden/)
  })
})

test.describe('the floating buttons on a narrow window', () => {
  test.use({ viewport: { width: 700, height: 900 } })

  test('lie over the bottom bar, and under the sidebar while it is in', async ({
    page,
  }) => {
    await openWorkspace(page, {
      gpu: false,
      init: () => {
        localStorage.setItem(
          'chaos-master-chaos-touch-layout-pref',
          JSON.stringify('desktop'),
        )
      },
    })
    const timeline = page.locator('[data-tour-target="show-timeline"]')
    const handle = page.getByTitle('Drag to move / double-tap to collapse')
    await expect(sidebar(page)).toHaveClass(/sidebarHidden/)

    // Dropped at the foot of the window, where the timeline opens over them.
    await handle.hover()
    await page.mouse.down()
    await page.mouse.move(60, 860, { steps: 5 })
    await page.mouse.up()
    await timeline.click()
    await expect(timeline).toHaveAttribute('title', /^Hide timeline/)
    await timeline.click()
    await expect(timeline).toHaveAttribute('title', 'Show timeline')

    // Dropped where a panel of the sidebar has its close button.
    const close = sidebar(page).getByRole('button', { name: 'Close (Esc)' })
    await sonification(page)
    await close.hover()
    const spot = (await close.boundingBox())!
    await close.click()
    await page.getByRole('button', { name: 'Collapse sidebar' }).click()
    await expect(sidebar(page)).toHaveClass(/sidebarHidden/)
    await handle.hover()
    await page.mouse.down()
    await page.mouse.move(spot.x + spot.width / 2, spot.y + spot.height / 2, {
      steps: 5,
    })
    await page.mouse.up()
    await sonification(page)
    await close.click()
    await expect(sonificationPanel(page)).toHaveCount(0)
  })
})

test.describe('the panels from the tools drawer on a phone', () => {
  test.use({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  })

  test.beforeEach(async ({ page }) => {
    await openWorkspace(page, { touch: true, gpu: false })
    await moreButton(page).click()
    await page.getByRole('menuitem', { name: 'Advanced tools' }).click()
  })

  for (const { tool, panel } of [
    { tool: 'Audio Reactive & Beats', panel: audioPanel },
    {
      tool: 'Breeding & Genetics',
      panel: (page: Page) => gallery(page, 'Pick Second Parent'),
    },
  ]) {
    test(`${tool} opens its panel in the desktop layout`, async ({ page }) => {
      await page
        .getByRole('dialog', { name: 'Advanced Tools Drawer' })
        .getByRole('button', { name: tool })
        .click()
      await expect(workspaceMenu(page)).toBeVisible()
      await expect(sidebar(page)).not.toHaveClass(/sidebarHidden/)
      await expect(panel(page)).toBeInViewport()
    })
  }

  test('nothing lies over the panel, from its close button to its last control', async ({
    page,
  }) => {
    await page
      .getByRole('dialog', { name: 'Advanced Tools Drawer' })
      .getByRole('button', { name: 'Audio Reactive & Beats' })
      .click()
    // A click waits until nothing else would take it. The bottom bar lay over
    // the first of the two, the floating buttons over the second.
    await sidebar(page)
      .getByRole('button', { name: /^Keep audio playing after closing/ })
      .click()
    await audioPanel(page).click()
    await expect(audioPanel(page)).toHaveCount(0)
  })
})
