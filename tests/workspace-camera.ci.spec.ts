// Pins the camera handlers MainWorkspace hands the view controls: zoom in 2D
// and the readout's reset of zoom and pan together, orbit, distance and field
// of view in 3D, each read back from the flame, and how Undo walks them back;
// and the camera the bottom bar shows at a held frame of the timeline
// (refactor WP5, before the camera code leaves MainWorkspace).
import { expect, test } from './helpers'
import { flameOf, IDENTITY_2D, IDENTITY_3D, openWorkspace, stopPlayback, undoStateOf, } from './workspaceNet'
import type { Page } from '@playwright/test'

/**
 * The canvas's own wheel and drag gestures are not here: they live in the
 * camera components inside the WebGPU canvas, and on the software adapter CI
 * runs on they move nothing once the device is lost. The bottom bar's
 * controls call the same setters (useWorkspaceCamera via MainWorkspace), so
 * the handlers are pinned through them.
 *
 * Not reachable here, for the same reason: panning by hand (the bar only
 * resets the pan), the 3D roll (Q and E in fly mode) and the 3D target (the
 * movement keys). Their only controls are those canvas cameras, which the
 * poster that replaces a lost canvas unmounts (lib/AutoCanvas.tsx). The
 * timeline's camera rotation is not read either: nothing outside the canvas
 * shows it.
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

/** Keyframes on the 2D camera that none of the flame's own values match. */
const cameraAnimation = {
  config: { fps: 24, startFrame: 0, endFrame: 20, loop: true },
  tracks: [
    {
      parameterPath: 'camera.zoom',
      keyframes: [
        { frame: 0, value: 2 },
        { frame: 20, value: 3 },
      ],
    },
    {
      parameterPath: 'camera.x',
      keyframes: [
        { frame: 0, value: 0.5 },
        { frame: 20, value: -0.5 },
      ],
    },
    {
      parameterPath: 'camera.y',
      keyframes: [
        { frame: 0, value: 0.25 },
        { frame: 20, value: 0.65 },
      ],
    },
  ],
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

    // One Undo takes the whole reset back, zoom and pan.
    await undo(page)
    await expect(zoomReadout(page)).toHaveText('135%')
    expect((await camera(page)).position).toEqual([0.2, -0.1])

    // Walked back to the end, the camera is where the link opened it.
    await undoAll(page)
    expect(await camera(page)).toEqual({
      zoom: 1.5,
      position: [0.2, -0.1],
      rotation: 0,
    })
    await expect(zoomReadout(page)).toHaveText('150%')
  })
})

test.describe('the 2D camera on the timeline', () => {
  test('shows the keyframed camera at a held frame, and an edit lets go', async ({
    page,
  }) => {
    await openWorkspace(page, {
      payload: { flame: flame2D, animation: cameraAnimation },
    })
    await stopPlayback(page)

    /** What the bar shows: zoom, X and Y. */
    const shown = async () => [
      await zoomReadout(page).textContent(),
      await coordinate(page, 'X').textContent(),
      await coordinate(page, 'Y').textContent(),
    ]

    // Stopped, the playhead holds its frame and the bar shows the camera the
    // keyframes give there, not the flame's own.
    await page.getByTestId('go-to-start').click()
    await expect(page.getByTestId('current-frame')).toHaveText('0')
    expect(await shown()).toEqual(['200%', 'X0.50', 'Y0.25'])
    await page.getByTestId('go-to-end').click()
    await expect(page.getByTestId('current-frame')).toHaveText('20')
    expect(await shown()).toEqual(['300%', 'X-0.50', 'Y0.65'])
    await page.getByTestId('previous-frame').click()
    await expect(page.getByTestId('current-frame')).toHaveText('19')
    expect(await shown()).toEqual(['295%', 'X-0.45', 'Y0.63'])

    // The frame is shown, never written: the flame keeps its own camera.
    expect(await camera(page)).toEqual({
      zoom: 1.5,
      position: [0.2, -0.1],
      rotation: 0,
    })

    // A zoom made there edits the flame's own camera, and the bar lets go of
    // the frame to show it.
    await page.getByRole('button', { name: 'Zoom in' }).click()
    expect((await camera(page)).zoom).toBe(1.5 / 0.9)
    await expect(zoomReadout(page)).toHaveText('167%')
    await expect(coordinate(page, 'X')).toHaveText('X0.20')
    await expect(coordinate(page, 'Y')).toHaveText('Y-0.10')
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
