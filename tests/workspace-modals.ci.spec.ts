// Pins each dialog MainWorkspace opens in the desktop layout: from the
// control a person uses there, the right dialog comes up, and it closes
// again; and that the two questions before a flame is replaced keep it when
// dismissed (refactor WP5, before the modal openers leave MainWorkspace).
import { expect, test } from './helpers'
import { dialogWith, flameOf, IDENTITY_2D, openDialogs, openWorkspace, recentNames, shareParam, workspaceMenu, } from './workspaceNet'
import type { Locator, Page } from '@playwright/test'

/**
 * These are the desktop layout's openers. The touch layout opens the same
 * dialogs from its More list (workspace-touch.ci.spec.ts). What accepting a
 * dialog does is pinned in workspace-dialog-answers.ci.spec.ts.
 *
 * Covered elsewhere and not repeated here: Share Link
 * (workspace-share.ci.spec.ts), Documentation (documentation.ci.spec.ts),
 * the confirmation before deleting a custom variation
 * (workspace-custom-variation.ci.spec.ts) and the Render dialog's Animation
 * tab (workspace-animation-export.ci.spec.ts).
 *
 * Not reachable on the software adapter: Share to Discord waits for a
 * rendered frame before its dialog opens, and the adapter has lost its device
 * by then. The ancestry tree's Compare needs a bred lineage to compare.
 */

/** Closes the top dialog with its own close button, and checks it went. */
async function closeWith(page: Page, dialog: Locator) {
  await dialog.getByRole('button', { name: 'Close modal' }).first().click()
  await expect(openDialogs(page)).toHaveCount(0)
}

/** Closes the top dialog with Escape, for the ones that have no button. */
async function closeWithEscape(page: Page) {
  await page.keyboard.press('Escape')
  await expect(openDialogs(page)).toHaveCount(0)
}

async function fromMenu(page: Page, item: RegExp) {
  await workspaceMenu(page).click()
  await page.getByRole('menuitem', { name: item }).click()
}

async function fromGenetics(page: Page, item: string) {
  await page.getByRole('button', { name: 'Genetics' }).click()
  await page.getByRole('menuitem', { name: item }).click()
}

const CUSTOM = {
  id: 'custom_00000000_0000_4000_8000_00000000c0de',
  name: 'Modal net twist',
  wgsl: 'return vec2f(pos).mul(varInfo.weight)',
  createdAt: 1,
  updatedAt: 1,
}

const flameUsing = (type: string) => ({
  version: '1.0',
  metadata: { name: 'Modal net', author: 'e2e', description: '' },
  transforms: {
    t1: {
      probability: 1,
      preAffine: { ...IDENTITY_2D, a: 0.5, e: 0.5 },
      postAffine: IDENTITY_2D,
      color: { x: 0.2, y: 0.8 },
      variations: { v1: { type, weight: 1 } },
    },
  },
  renderSettings: { exposure: 1, skipIters: 20 },
})

function seedLibrary(def: { id: string }) {
  const { id } = def
  localStorage.setItem(
    'chaos-master-custom-variations',
    JSON.stringify({ version: 1, variations: { [id]: def } }),
  )
}

test.describe('the toolbar dialogs', () => {
  test.beforeEach(async ({ page }) => {
    await openWorkspace(page)
  })

  test('Load Flame', async ({ page }) => {
    await page.getByRole('button', { name: 'Load Flame' }).click()
    await closeWith(page, await dialogWith(page, 'Discover Fractal Flames'))
  })

  test('Render image or animation', async ({ page }) => {
    await page
      .getByRole('button', { name: 'Render image or animation' })
      .click()
    await closeWith(page, await dialogWith(page, 'Render Flame'))
  })

  test('Logo/Favicon', async ({ page }) => {
    await page.getByRole('button', { name: 'Logo/Favicon' }).click()
    await closeWith(page, await dialogWith(page, 'Icon Generator'))
  })

  test('Gallery, from the view controls', async ({ page }) => {
    await page.getByRole('button', { name: 'Gallery…' }).click()
    await closeWith(page, await dialogWith(page, 'Flame Gallery'))
  })
})

test.describe('the menu dialogs', () => {
  test.beforeEach(async ({ page }) => {
    await openWorkspace(page)
  })

  test('Quick GPU Benchmark', async ({ page }) => {
    await fromMenu(page, /Quick GPU Benchmark/)
    await dialogWith(page, 'Run Benchmark')
    await closeWithEscape(page)
  })

  test('Settings and more', async ({ page }) => {
    await fromMenu(page, /Settings and more/)
    await dialogWith(page, 'Compact')
    await closeWithEscape(page)
  })

  test('Browse Flame Gallery', async ({ page }) => {
    await fromMenu(page, /Browse Flame Gallery/)
    await closeWith(page, await dialogWith(page, 'Flame Gallery'))
  })

  test('Genetics: Simulator', async ({ page }) => {
    await fromGenetics(page, 'Simulator…')
    await closeWith(page, await dialogWith(page, 'Population Simulator'))
  })

  test('Genetics: Ancestry', async ({ page }) => {
    await fromGenetics(page, 'Ancestry…')
    await closeWith(page, await dialogWith(page, 'Ancestry Tree'))
  })
})

test.describe('the sidebar dialogs', () => {
  test.beforeEach(async ({ page }) => {
    await openWorkspace(page, { init: seedLibrary, initArg: CUSTOM })
  })

  test('Migration', async ({ page }) => {
    await page.getByRole('button', { name: /Migration$/ }).click()
    await closeWith(page, await dialogWith(page, 'Migration Toolbox'))
  })

  test('the variation selector, on a right click', async ({ page }) => {
    await page
      .locator('[data-tour-target="variation-type"]')
      .first()
      .click({ button: 'right' })
    await closeWith(page, await dialogWith(page, 'Select Variation'))
  })

  test('Create Variation', async ({ page }) => {
    await page.getByText('Custom Variations', { exact: true }).click()
    await page.getByRole('button', { name: 'Create Variation' }).click()
    await closeWith(page, await dialogWith(page, 'Custom Variation Editor'))
  })

  test('Share variation link', async ({ page }) => {
    await page.getByText('Custom Variations', { exact: true }).click()
    await page.getByTitle('Share variation link').click()
    await closeWith(page, await dialogWith(page, 'Share custom variation'))
  })
})

test.describe('the dialogs a link opens', () => {
  test('a flame link with a custom variation asks to keep it', async ({
    page,
  }) => {
    await openWorkspace(page, {
      payload: { flame: flameUsing(CUSTOM.id), customVariations: [CUSTOM] },
    })
    const dialog = await dialogWith(page, 'Custom variations included')
    await expect(dialog.getByText(CUSTOM.name).first()).toBeVisible()
    await closeWith(page, dialog)
  })

  test('a variation link offers the variation', async ({ page }) => {
    await openWorkspace(page, {
      query: `?cv=${shareParam({ variation: CUSTOM })}`,
    })
    const dialog = await dialogWith(page, 'Shared custom variation')
    await expect(dialog.getByText(CUSTOM.name).first()).toBeVisible()
    await closeWith(page, dialog)
  })
})

/**
 * How many flames Recents keeps: MAX_RECENT_FLAMES in
 * packages/app/src/utils/recentFlames.ts. The app's modules are not
 * importable from a spec (their `@/` imports resolve only in Vite), so it is
 * restated here, and the dialog is checked to say the same number: a changed
 * limit fails on that line rather than with a question that never came.
 */
const RECENTS_LIMIT = 150

test.describe('the questions before a flame is replaced', () => {
  test('Recents full: Save for Later asks, and a dismissal keeps the oldest', async ({
    page,
  }) => {
    await openWorkspace(page, {
      init: (limit) => {
        const flame = { transforms: {}, renderSettings: {} }
        const entries = Array.from({ length: limit }, (_, i) => ({
          id: `recent-${i}`,
          name: `Kept ${i}`,
          flame,
          savedAt: 1_700_000_000_000 - i,
        }))
        localStorage.setItem(
          'chaos-master-recent-flames',
          JSON.stringify(entries),
        )
      },
      initArg: RECENTS_LIMIT,
    })
    const before = await flameOf(page)
    await page.getByRole('button', { name: 'Save for Later' }).click()
    const dialog = await dialogWith(page, `Kept ${RECENTS_LIMIT - 1}`)
    await expect(
      dialog.getByText(new RegExp(`\\b${RECENTS_LIMIT}\\b`)).first(),
    ).toBeVisible()
    await closeWithEscape(page)

    // Nothing was saved over: the oldest is still kept, the list is as full
    // as it was, and the open flame is the same one.
    const names = await recentNames(page)
    expect(names).toHaveLength(RECENTS_LIMIT)
    expect(names).toContain(`Kept ${RECENTS_LIMIT - 1}`)
    expect(await flameOf(page)).toEqual(before)
  })

  test('storage refused: New Flame asks before dropping the unsaved one', async ({
    page,
  }) => {
    await openWorkspace(page, {
      init: () => {
        const setItem = Reflect.get(Storage.prototype, 'setItem')
        Storage.prototype.setItem = function (
          this: Storage,
          key: string,
          value: string,
        ) {
          if (key === 'chaos-master-recent-flames') {
            throw new DOMException('refused', 'QuotaExceededError')
          }
          Reflect.apply(setItem, this, [key, value])
        }
      },
    })
    // Any edit makes the open flame unsaved work.
    await page.getByRole('button', { name: 'Zoom in' }).click()
    const edited = await flameOf(page)
    await page.getByRole('button', { name: 'New Flame' }).click()
    await dialogWith(page, 'Could Not Save This Flame')
    await closeWithEscape(page)

    // Dismissed, the question keeps the unsaved flame open.
    expect(await flameOf(page)).toEqual(edited)
  })
})
