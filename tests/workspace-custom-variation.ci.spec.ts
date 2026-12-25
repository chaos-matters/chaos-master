// Pins what deleting a custom variation from the library does today: a flame
// that uses it is asked about first and keeps its transforms, the variation
// is marked unavailable, and the toast's Undo brings it back (refactor WP5,
// before the delete handler leaves MainWorkspace).
import { expect, test } from './helpers'
import { flameOf, IDENTITY_2D, openDialogs, openWorkspace, undoStateOf, } from './workspaceNet'
import type { Page } from '@playwright/test'
import type { FlameDetail } from './workspaceNet'

/**
 * The library lives outside the flame's undo history, so there is no history
 * step to undo: the recovery is the toast's Undo action, and the flame itself
 * never changes. These tests pin that as it is.
 */

const LIBRARY_KEY = 'chaos-master-custom-variations'

const TWIST = {
  id: 'custom_00000000_0000_4000_8000_0000000071a1',
  name: 'Net twist',
  wgsl: 'return vec2f(pos).mul(varInfo.weight)',
  createdAt: 1,
  updatedAt: 1,
}

/** One the open flame does not use. */
const SPARE = {
  id: 'custom_00000000_0000_4000_8000_0000000075a2',
  name: 'Net spare',
  wgsl: 'return vec2f(pos).mul(varInfo.weight * 0.5)',
  createdAt: 2,
  updatedAt: 2,
}

const flame = {
  version: '1.0',
  metadata: { name: 'Custom variation net', author: 'e2e', description: '' },
  transforms: {
    t1: {
      probability: 1,
      preAffine: { ...IDENTITY_2D, a: 0.5, e: 0.5 },
      postAffine: IDENTITY_2D,
      color: { x: 0.2, y: 0.8 },
      variations: { v1: { type: TWIST.id, weight: 1 } },
    },
    t2: {
      probability: 0.5,
      preAffine: { ...IDENTITY_2D, a: 0.6, e: 0.6, f: -0.3 },
      postAffine: IDENTITY_2D,
      color: { x: 0.7, y: 0.1 },
      variations: { v2: { type: 'linearVar', weight: 1 } },
    },
  },
  renderSettings: { exposure: 1, skipIters: 20 },
}

function seedLibrary(defs: { id: string }[]) {
  localStorage.setItem(
    'chaos-master-custom-variations',
    JSON.stringify({
      version: 1,
      variations: Object.fromEntries(defs.map((def) => [def.id, def])),
    }),
  )
}

/** The ids the saved library holds. */
const libraryIds = (page: Page) =>
  page.evaluate((key) => {
    const raw = localStorage.getItem(key)
    if (!raw) return []
    const store = JSON.parse(raw) as { variations: Record<string, unknown> }
    return Object.keys(store.variations).sort()
  }, LIBRARY_KEY)

const types = (detail: FlameDetail) =>
  Object.values(detail.transforms).flatMap((t) =>
    Object.values(t.variations).map((v) => v.type),
  )

/** The Custom Variations card, opened. */
async function openCard(page: Page) {
  await page.getByText('Custom Variations', { exact: true }).click()
}

/** A variation's row in the card: its name and its buttons. */
const row = (page: Page, name: string) =>
  page.getByText(name, { exact: true }).locator('..')

/** Production CSS modules name a class `_<name>_<hash>_<line>`. */
const toast = (page: Page, text: string) =>
  page.locator('[class^="_toast_"]', { hasText: text })

/** The variation button of the transform that uses TWIST. */
const twistButton = (page: Page) =>
  page.locator('[data-tour-target="variation-type"][value^="custom_"]')

test.describe('deleting a custom variation', () => {
  test.beforeEach(async ({ page }) => {
    await openWorkspace(page, {
      payload: { flame },
      init: seedLibrary,
      initArg: [TWIST, SPARE],
    })
    await openCard(page)
  })

  test('one the flame uses is asked about, and a no keeps it', async ({
    page,
  }) => {
    await row(page, TWIST.name).getByTitle('Delete', { exact: true }).click()
    const dialog = openDialogs(page)
    await expect(dialog.getByText('Delete Custom Variation')).toBeVisible()
    await expect(dialog.getByText(TWIST.name)).toBeVisible()

    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(openDialogs(page)).toHaveCount(0)
    await expect(row(page, TWIST.name)).toBeVisible()
    expect(await libraryIds(page)).toEqual([TWIST.id, SPARE.id].sort())
  })

  test('a yes deletes it, leaves the flame as it was, and Undo restores it', async ({
    page,
  }) => {
    const before = await flameOf(page)
    const history = await undoStateOf(page)
    expect(types(before)).toEqual([TWIST.id, 'linearVar'])
    await expect(twistButton(page)).toHaveAttribute('title', TWIST.name)

    await row(page, TWIST.name).getByTitle('Delete', { exact: true }).click()
    await openDialogs(page)
      .getByRole('button', { name: 'Delete anyway' })
      .click()
    await expect(openDialogs(page)).toHaveCount(0)

    // Gone from the library and the card; the flame still names it, and its
    // button says it is unavailable.
    await expect(row(page, TWIST.name)).toHaveCount(0)
    expect(await libraryIds(page)).toEqual([SPARE.id])
    expect(await flameOf(page)).toEqual(before)
    // With the definition gone, the button can only name the id.
    await expect(twistButton(page)).toHaveAttribute(
      'title',
      `${TWIST.id} — custom variation unavailable (deleted from your library)`,
    )
    // No history step was made for it.
    expect(await undoStateOf(page)).toEqual(history)

    const deleted = toast(page, `Deleted custom variation "${TWIST.name}"`)
    await expect(deleted).toBeVisible()
    await deleted.getByRole('button', { name: 'Undo' }).click()
    await expect(toast(page, `Restored "${TWIST.name}"`)).toBeVisible()
    await expect(row(page, TWIST.name)).toBeVisible()
    expect(await libraryIds(page)).toEqual([TWIST.id, SPARE.id].sort())
    await expect(twistButton(page)).toHaveAttribute('title', TWIST.name)
    expect(await flameOf(page)).toEqual(before)
  })

  test('one the flame does not use goes without a question', async ({
    page,
  }) => {
    await row(page, SPARE.name).getByTitle('Delete', { exact: true }).click()
    await expect(
      toast(page, `Deleted custom variation "${SPARE.name}"`),
    ).toBeVisible()
    await expect(openDialogs(page)).toHaveCount(0)
    await expect(row(page, SPARE.name)).toHaveCount(0)
    expect(await libraryIds(page)).toEqual([TWIST.id])
  })
})
