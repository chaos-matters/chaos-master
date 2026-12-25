// Pins what Share Link makes of the open flame (the flame as it is now, its
// animation and its audio wiring), and that opening the link gives the same
// flame back (refactor WP5, before the share code leaves MainWorkspace).
import { expect, test } from './helpers'
import { decodeParam, flameOf, IDENTITY_2D, openDialogs, openWorkspace, stopPlayback, } from './workspaceNet'
import type { Page } from '@playwright/test'
import type { FlameDetail } from './workspaceNet'

/**
 * The dialog itself (its toggles, Copy JSON, the short link) is tested with
 * the real component in ShareLinkModal.test.tsx and ShareLinkModal.copy.test.tsx.
 * What only the running workspace can show is what MainWorkspace hands it:
 * the live flame, the timeline's tracks and config, and the audio wiring, and
 * how the link is applied when it is opened.
 */

const flame = {
  version: '1.0',
  metadata: { name: 'Share net', author: 'e2e', description: 'round trip' },
  transforms: {
    t1: {
      probability: 1,
      preAffine: { ...IDENTITY_2D, a: 0.5, e: 0.5, c: 0.25 },
      postAffine: IDENTITY_2D,
      color: { x: 0.2, y: 0.8 },
      variations: { v1: { type: 'linearVar', weight: 1 } },
    },
    t2: {
      probability: 0.5,
      preAffine: { ...IDENTITY_2D, a: 0.6, e: 0.6, f: -0.3 },
      postAffine: IDENTITY_2D,
      color: { x: 0.7, y: 0.1 },
      variations: { v2: { type: 'sinusoidalVar', weight: 0.8 } },
    },
  },
  renderSettings: {
    exposure: 1,
    skipIters: 20,
    camera: { zoom: 1.5, position: [0.2, -0.1], rotation: 0 },
  },
}

/** An end frame no default uses, so seeing it proves the animation loaded. */
const END_FRAME = 61

const animation = {
  config: { fps: 24, startFrame: 0, endFrame: END_FRAME, loop: true },
  tracks: [
    {
      parameterPath: 'palettePhase',
      keyframes: [
        { frame: 0, value: 0 },
        { frame: END_FRAME, value: 1 },
      ],
    },
  ],
}

/** Wiring a person made: not the default, so the dialog sends it along. */
const audio = {
  preset: 'custom',
  mappings: [
    {
      audioFeature: 'bass',
      target: { kind: 'renderSetting', param: 'vibrancy' },
      sensitivity: 1,
      range: [0.5, 1.5],
    },
  ],
}

type SharePayload = {
  flame: FlameDetail
  animation?: {
    tracks: {
      parameterPath: string
      keyframes: { frame: number; value: number }[]
    }[]
    config: Record<string, unknown>
  }
  audio?: unknown
  customVariations?: unknown[]
}

/** Opens Share Link from the toolbar and reads the link it offers. */
async function shareLink(page: Page) {
  await page.getByRole('button', { name: 'Share Link' }).click()
  const dialog = openDialogs(page)
  await expect(dialog.getByText('Share Link', { exact: true })).toBeVisible()
  const box = dialog.locator('textarea')
  await expect(box).toHaveValue(/[?&]flame=/)
  const url = new URL(await box.inputValue())
  const param = url.searchParams.get('flame')!
  return { url, payload: decodeParam(param) as SharePayload }
}

async function closeDialog(page: Page) {
  await openDialogs(page)
    .getByRole('button', { name: 'Close', exact: true })
    .click()
  await expect(openDialogs(page)).toHaveCount(0)
}

/** What a track says, without the fields the timeline adds when it loads. */
const keyframesOf = (payload: SharePayload) =>
  payload.animation?.tracks.map((track) => ({
    parameterPath: track.parameterPath,
    keyframes: track.keyframes.map(({ frame, value }) => ({ frame, value })),
  }))

test.describe('share link', () => {
  test('carries the flame as it is now, with its animation and wiring', async ({
    page,
  }) => {
    await openWorkspace(page, { payload: { flame, animation, audio } })
    await expect(page.getByTestId('end-frame')).toHaveText(String(END_FRAME))

    // The link opened playing; Share pauses it. The first link is the flame
    // as it arrived.
    const first = await shareLink(page)
    expect(first.url.origin).toBe(new URL(page.url()).origin)
    expect(first.url.pathname).toBe('/')
    expect(first.payload.flame).toEqual(await flameOf(page))
    expect(first.payload.flame.metadata?.name).toBe('Share net')
    expect(first.payload.flame.renderSettings.camera.zoom).toBe(1.5)
    await closeDialog(page)

    // An edit made after that is in the next link: the dialog reads the open
    // document, not the one it saw first.
    await page.getByRole('button', { name: 'Zoom in' }).click()
    const second = await shareLink(page)
    const now = await flameOf(page)
    expect(now.renderSettings.camera.zoom).toBe(1.5 / 0.9)
    expect(second.payload.flame).toEqual(now)

    expect(keyframesOf(second.payload)).toEqual(animation.tracks)
    expect(second.payload.animation?.config).toMatchObject(animation.config)
    expect(second.payload.audio).toEqual(audio)
    expect(second.payload.customVariations).toBeUndefined()
  })

  test('opens to the same flame, animation and wiring it was made from', async ({
    page,
  }) => {
    await openWorkspace(page, { payload: { flame, animation, audio } })
    await stopPlayback(page)
    await page.getByRole('button', { name: 'Zoom in' }).click()
    const made = await shareLink(page)

    await page.goto(made.url.toString(), { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => 'webmcp' in window, undefined, {
      timeout: 20_000,
    })
    await expect(page.getByTestId('end-frame')).toHaveText(String(END_FRAME))
    expect(await flameOf(page)).toEqual(made.payload.flame)

    // And sharing it again gives the same link back, the wiring the link
    // brought included.
    const again = await shareLink(page)
    expect(again.payload).toEqual(made.payload)
    expect(again.payload.audio).toEqual(audio)
  })
})
