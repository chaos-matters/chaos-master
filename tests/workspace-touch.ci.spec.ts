// Pins the dialogs the touch layout opens from its More list, the handlers
// MainWorkspace hands both touch shells (refactor WP5, before the touch
// openers leave MainWorkspace).
import { expect, test } from './helpers'
import { dialogWith, IDENTITY_2D, moreButton, openDialogs, openWorkspace, readShareLink, } from './workspaceNet'
import type { Page } from '@playwright/test'

/**
 * The phone's shell is used here. The tablet's navigation rail builds the
 * same More list from the same handlers (components/Shell/moreMenuItems.ts).
 * Documentation from More is covered in documentation.ci.spec.ts.
 */

const flame = {
  version: '1.0',
  metadata: { name: 'Touch net', author: 'e2e', description: '' },
  transforms: {
    t1: {
      probability: 1,
      preAffine: { ...IDENTITY_2D, a: 0.5, e: 0.5 },
      postAffine: IDENTITY_2D,
      color: { x: 0.2, y: 0.8 },
      variations: { v1: { type: 'linearVar', weight: 1 } },
    },
  },
  renderSettings: { exposure: 1, skipIters: 20 },
}

async function fromMore(page: Page, item: string) {
  await moreButton(page).click()
  await page.getByRole('menuitem', { name: item }).click()
}

test.describe('the More list on a phone', () => {
  test.use({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  })

  test.beforeEach(async ({ page }) => {
    await openWorkspace(page, { payload: { flame }, touch: true })
  })

  test('Share link offers a link to the open flame', async ({ page }) => {
    await fromMore(page, 'Share link')
    const { payload } = await readShareLink(page)
    expect(payload.flame.metadata?.name).toBe('Touch net')
    await page.keyboard.press('Escape')
    await expect(openDialogs(page)).toHaveCount(0)
  })

  test('Export options opens the Render dialog', async ({ page }) => {
    await fromMore(page, 'Export options')
    const dialog = await dialogWith(page, 'Render Flame')
    await dialog.getByRole('button', { name: 'Close modal' }).first().click()
    await expect(openDialogs(page)).toHaveCount(0)
  })
})
