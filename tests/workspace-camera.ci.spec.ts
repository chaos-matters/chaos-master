// Pins the camera handlers MainWorkspace hands the view controls: pan and zoom
// in 2D, orbit, distance and field of view in 3D, each read back from the
// flame, and how Undo walks them back (refactor WP5, before the camera code
// leaves MainWorkspace).
import { expect, test } from './helpers'
import { flameOf, IDENTITY_2D, IDENTITY_3D, openWorkspace, undoStateOf, } from './workspaceNet'
import type { Page } from '@playwright/test'

/**
 * The canvas's own wheel and drag gestures are not here: they live in the
 * camera components inside the WebGPU canvas, and on the software adapter CI
 * runs on they move nothing once the device is lost. The bottom bar's
 * controls call the same setters (useWorkspaceCamera via MainWorkspace), so
 * the handlers are pinned through them.
 */

const flame2D = {
  version: '1.0',
  metadata: { name: 'Camera net 2D', author: 'e2e', description: '' },
  transforms: {
    t1: {
      probability: 1,
      preAffine: { ...IDENTITY_2D, a: 0.5, e: 0.5 },
      postAffine: IDENTITY_2D,
      color: { x: 0.2, y: 0.8 },
      variations: { v1: { type: 'linearVar', weight: 1 } },
    },
  },
  renderSettings: {
    exposure: 1,
    skipIters: 20,
    camera: { zoom: 1.5, position: [0.2, -0.1], rotation: 0 },
  },
}

const camera3D = {
  theta: 0.4,
  phi: 1.2,
  radius: 6,
  target: [0, 0, 0],
  fov: 55,
  roll: 0.1,
}

const flame3D = {
  version: '1.0',
  metadata: { name: 'Camera net 3D', author: 'e2e', description: '' },
  transforms: {
    t1: {
      probability: 1,
      preAffine: { ...IDENTITY_3D, a: 0.5, f: 0.5, k: 0.5 },
      postAffine: IDENTITY_3D,
      color: { x: 0.2, y: 0.8 },
      variations: { v1: { type: 'linear3D', weight: 1 } },
    },
  },
  renderSettings: {
    exposure: 0.25,
    skipIters: 1,
    dimensions: 3,
    camera: { zoom: 1, position: [0, 0] },
    camera3D,
  },
}

const camera = async (page: Page) => (await flameOf(page)).renderSettings.camera
const orbit = async (page: Page) =>
  (await flameOf(page)).renderSettings.camera3D

/** The zoom readout between Zoom out and Zoom in; it also resets the view. */
const zoomReadout = (page: Page) => page.getByRole('button', { name: /^\d+%$/ })
const coordinate = (page: Page, axis: 'X' | 'Y') =>
  page.getByRole('button', {
    name: `Target camera ${axis} position for keyframing`,
  })
const undo = (page: Page) =>
  page.getByRole('button', { name: 'Undo', exact: true }).click()

/** Undo until there is nothing left to undo. */
async function undoAll(page: Page) {
  for (let i = 0; i < 20 && (await undoStateOf(page)).canUndo; i++) {
    await undo(page)
  }
  expect((await undoStateOf(page)).canUndo).toBe(false)
}

/** Types a value into one of the 3D camera's scrub fields, as a person
 *  does: double-click, type, Enter. */
async function type3D(page: Page, path: string, value: string) {
  const field = page.locator(
    `[data-tour-target="camera3D-controls"] [data-parameter-path="${path}"]`,
  )
  await field.dblclick()
  await field.locator('input').fill(value)
  await field.locator('input').press('Enter')
}

test.describe('the 2D camera', () => {
  test('zooms, resets the view, and undoes each step', async ({ page }) => {
    await openWorkspace(page, { payload: { flame: flame2D } })
    await expect(zoomReadout(page)).toHaveText('150%')
    await expect(coordinate(page, 'X')).toHaveText('X0.20')
    await expect(coordinate(page, 'Y')).toHaveText('Y-0.10')

    await page.getByRole('button', { name: 'Zoom in' }).click()
    expect(await camera(page)).toEqual({
      zoom: 1.5 / 0.9,
      position: [0.2, -0.1],
      rotation: 0,
    })
    await expect(zoomReadout(page)).toHaveText('167%')

    await page.getByRole('button', { name: 'Zoom out' }).click()
    await page.getByRole('button', { name: 'Zoom out' }).click()
    expect((await camera(page)).zoom).toBe((1.5 / 0.9) * 0.9 * 0.9)
    await expect(zoomReadout(page)).toHaveText('135%')

    // The readout resets zoom and pan together.
    await zoomReadout(page).click()
    expect(await camera(page)).toEqual({
      zoom: 1,
      position: [0, 0],
      rotation: 0,
    })
    await expect(zoomReadout(page)).toHaveText('100%')
    await expect(coordinate(page, 'X')).toHaveText('X0.00')
    await expect(coordinate(page, 'Y')).toHaveText('Y0.00')

    // Undo takes the pan back first. The one click is two history steps
    // today, so how many Undos the reset takes is not pinned: walked back to
    // the end, the camera is where the link opened it.
    await undo(page)
    expect((await camera(page)).position).toEqual([0.2, -0.1])
    await undoAll(page)
    expect(await camera(page)).toEqual({
      zoom: 1.5,
      position: [0.2, -0.1],
      rotation: 0,
    })
    await expect(zoomReadout(page)).toHaveText('150%')
  })
})

test.describe('the 3D camera', () => {
  test('orbits, moves and widens, one Undo per edit', async ({ page }) => {
    await openWorkspace(page, { payload: { flame: flame3D } })
    expect(await orbit(page)).toEqual(camera3D)

    await type3D(page, 'camera3D.theta', '90')
    await type3D(page, 'camera3D.phi', '45')
    await type3D(page, 'camera3D.radius', '8')
    await type3D(page, 'camera3D.fov', '70')
    expect(await orbit(page)).toEqual({
      ...camera3D,
      theta: (90 * Math.PI) / 180,
      phi: (45 * Math.PI) / 180,
      radius: 8,
      fov: 70,
    })

    await undo(page)
    expect(await orbit(page)).toEqual({
      ...camera3D,
      theta: (90 * Math.PI) / 180,
      phi: (45 * Math.PI) / 180,
      radius: 8,
    })
    await undo(page)
    await undo(page)
    await undo(page)
    expect(await orbit(page)).toEqual(camera3D)
  })
})
