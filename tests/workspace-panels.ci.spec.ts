// Pins which sidebar panel each opener in the desktop layout shows, which ones
// it closes, and what it leaves alone: the sidebar's own visibility, a diff
// on top, a sidebar slid away on a narrow window. Then the panels a phone
// opens from its tools drawer, which switches it to the desktop layout.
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
 * so a flag can stay set under a panel that covers it; the diff checks below
 * pin one such case.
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

  test('Blend brings a hidden sidebar back, the Audio menu does not', async ({
    page,
  }) => {
    await hideSidebar(page)
    await audioReactive(page)
    await expect(sidebar(page)).toHaveCount(0)

    await pickBlend(page)
    await expect(gallery(page)).toBeVisible()
    // Blend closed the audio panel it found under the hidden sidebar.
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

  test('a diff stays over the panel the Audio menu opens under it', async ({
    page,
  }) => {
    await openDiff(page)
    await audioReactive(page)
    await expect(diffPanel(page)).toBeVisible()
    await expect(audioPanel(page)).toHaveCount(0)

    // Back to Editor closes only the diff, so the audio panel shows.
    await diffPanel(page).click()
    await expect(audioPanel(page)).toBeVisible()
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

  test('Blend and the Audio menu leave the sidebar slid away', async ({
    page,
  }) => {
    await pickBlend(page)
    await expect(gallery(page)).toBeAttached()
    await expect(sidebar(page)).toHaveClass(/sidebarHidden/)

    await audioReactive(page)
    await expect(audioPanel(page)).toBeAttached()
    await expect(sidebar(page)).toHaveClass(/sidebarHidden/)

    await page.getByRole('button', { name: 'Toggle sidebar' }).click()
    await expect(sidebar(page)).not.toHaveClass(/sidebarHidden/)
    await expect(audioPanel(page)).toBeVisible()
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
      await expect(panel(page)).toBeAttached()
      await expect(sidebar(page)).toHaveClass(/sidebarHidden/)
      await page.getByRole('button', { name: 'Toggle sidebar' }).click()
      await expect(panel(page)).toBeVisible()
    })
  }
})
