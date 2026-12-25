// Pins how an animation export starts from the workspace: the Render dialog's
// Animation tab holds the timeline's frame range and rate, and Render
// Animation starts the export on the main canvas with the dialog's settings
// (refactor WP5, before the export code leaves MainWorkspace).
import { expect, test } from './helpers'
import { IDENTITY_2D, openDialogs, openWorkspace, stopPlayback, } from './workspaceNet'
import type { Page } from '@playwright/test'

/**
 * No film is rendered: the software adapter CI runs on has lost its WebGPU
 * device before the first frame would finish. The spec stops at the point
 * the export has started (the workspace says it is rendering, and the
 * progress counts the frames the dialog asked for) and cancels it there.
 * What the export then does frame by frame is pinned in
 * utils/animationExport.test.ts.
 *
 * The export size is not pinned: once the device is lost the canvas is a
 * poster that nothing sizes, so the size MainWorkspace hands it during an
 * export cannot be read here.
 */

const flame = {
  version: '1.0',
  metadata: { name: 'Export net', author: 'e2e', description: '' },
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

const animation = {
  config: { fps: 30, startFrame: 0, endFrame: 47, loop: true },
  tracks: [
    {
      parameterPath: 'palettePhase',
      keyframes: [
        { frame: 0, value: 0 },
        { frame: 47, value: 1 },
      ],
    },
  ],
}

async function openRenderDialog(page: Page) {
  await page.getByRole('button', { name: 'Render image or animation' }).click()
  const dialog = openDialogs(page)
  await expect(dialog.getByText('Render Flame')).toBeVisible()
  return dialog
}

const field = (dialog: ReturnType<typeof openDialogs>, label: string) =>
  dialog.locator('label', { hasText: label }).locator('input')

test.describe('starting an animation export', () => {
  test('the dialog holds the timeline, and Render starts the export', async ({
    page,
  }) => {
    await openWorkspace(page, { payload: { flame, animation } })
    await stopPlayback(page)

    const dialog = await openRenderDialog(page)
    await dialog.getByRole('button', { name: 'Animation', exact: true }).click()
    await expect(field(dialog, 'Start Frame')).toHaveValue('0')
    await expect(field(dialog, 'End Frame')).toHaveValue('47')
    await expect(field(dialog, 'FPS')).toHaveValue('30')
    await expect(field(dialog, 'Play Count')).toHaveValue('1')
    await expect(field(dialog, 'Name')).toHaveValue('Export net')

    // Two plays of frames 0 to 47: 96 frames to render.
    await field(dialog, 'Play Count').fill('2')
    await field(dialog, 'Play Count').press('Tab')
    await dialog.getByRole('button', { name: 'Render Animation' }).click()
    await expect(openDialogs(page)).toHaveCount(0)

    // Started, on the main canvas: the workspace says so, and the progress
    // counts the frames the dialog asked for.
    const rendering = page.getByText('Rendering animation...', { exact: true })
    await expect(rendering).toBeVisible()
    await expect(
      page.getByText('Rendering Animation...', { exact: true }),
    ).toBeVisible()
    await expect(page.getByText(/^frame \d+ \/ \d+$/)).toHaveText(
      'frame 1 / 96',
    )

    // Cancelled, the workspace is given back.
    await page.getByTitle('Cancel and discard').first().click()
    await expect(rendering).toBeHidden()
    await expect(page.getByText(/^frame \d+ \/ \d+$/)).toBeHidden()
  })
})
