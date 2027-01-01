// A loop plays on the timeline it was made with, wherever it is opened from,
// and leaves nothing of it to the animation opened next.
import { expect, test } from './helpers'
import { dialogWith, openWorkspace } from './workspaceNet'
import type { Page } from '@playwright/test'

const LOOP = 'Silk Current Gnarl' // 180 frames
const OLDER = 'Camera Pan & Exposure' // no timeline of its own

const frames = (page: Page) => page.getByRole('spinbutton', { name: 'Frames' })

async function pickAnimation(page: Page, name: string) {
  await page.getByRole('button', { name: 'Load Flame' }).first().click()
  const dialog = await dialogWith(page, '2D Animation Examples')
  const section = dialog.locator('h2', { hasText: '2D Animation Examples' })
  await section.locator('..').getByRole('button', { name }).first().click()
  await expect(page.getByText('Animation loaded:')).toBeVisible()
}

test('Load Flame: a loop opens at its own length, the next one at 90', async ({
  page,
}) => {
  await openWorkspace(page, { gpu: false })
  await pickAnimation(page, LOOP)
  await expect(frames(page)).toHaveValue('180')
  await pickAnimation(page, OLDER)
  await expect(frames(page)).toHaveValue('90')
})

test('the welcome screen: a loop keeps its length, built in or from Recents', async ({
  page,
}) => {
  await openWorkspace(page, { gpu: false })
  await pickAnimation(page, LOOP)
  await page.getByRole('button', { name: 'Save for Later' }).click()

  for (const section of ['Recent', 'Animated Examples']) {
    const visit = await page.context().newPage()
    // Without WebGPU, as above: under the previews here the software adapter
    // loses its device.
    await visit.addInitScript(() => {
      localStorage.removeItem('chaos-master-welcome-dismissed')
      Object.defineProperty(Navigator.prototype, 'gpu', {
        get: () => undefined,
      })
    })
    await visit.goto('/', { waitUntil: 'domcontentloaded' })
    const heading = visit.getByText(section, { exact: true })
    await heading
      .locator('xpath=../following-sibling::div[1]')
      .getByTitle(LOOP, { exact: true })
      .click({ timeout: 20_000 })
    await expect(frames(visit)).toHaveValue('180', { timeout: 20_000 })
    await visit.close()
  }
})
