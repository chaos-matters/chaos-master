// Pins the 2D/3D switch as MainWorkspace runs it: the 2D flame and its tracks
// are put aside, 3D opens on a flame and tracks of its own, and switching back
// brings the 2D pair back as it was (refactor WP5, before the switch leaves
// MainWorkspace). One Undo of the switch, or of New Flame, brings the flame
// and its tracks back too.
import { expect, test } from './helpers'
import { animationNow, closeShareLink, expectOneUndoBringsBack, flameOf, IDENTITY_2D, keyframesOf, openWorkspace, shareLink, stopPlayback, } from './workspaceNet'

/**
 * The tracks are read from Share Link, the one place outside the canvas that
 * shows the timeline's tracks whole. The 3D flame is not pinned beyond being
 * 3D and not the 2D one: which starter it is, is the switch's choice.
 */

const flame = {
  version: '1.0',
  metadata: { name: 'Dimension net', author: 'e2e', description: '' },
  transforms: {
    t1: {
      probability: 1,
      preAffine: { ...IDENTITY_2D, a: 0.5, e: 0.5, c: 0.25 },
      postAffine: IDENTITY_2D,
      color: { x: 0.2, y: 0.8 },
      variations: { v1: { type: 'linearVar', weight: 1 } },
    },
  },
  renderSettings: { exposure: 1, skipIters: 20 },
}

const animation = {
  config: { fps: 24, startFrame: 0, endFrame: 61, loop: true },
  tracks: [
    {
      parameterPath: 'palettePhase',
      keyframes: [
        { frame: 0, value: 0 },
        { frame: 61, value: 1 },
      ],
    },
  ],
}

test.describe('the 2D/3D switch', () => {
  test('puts the 2D flame and its tracks aside, and brings them back', async ({
    page,
  }) => {
    await openWorkspace(page, { payload: { flame, animation } })
    await stopPlayback(page)
    const flame2D = await flameOf(page)
    expect(flame2D.renderSettings.dimensions ?? 2).toBe(2)

    await page.getByTitle('Switch to 3D').click()
    const flame3D = await flameOf(page)
    expect(flame3D.renderSettings.dimensions).toBe(3)
    expect(flame3D).not.toEqual(flame2D)
    // 3D starts without the 2D tracks.
    const in3D = await shareLink(page)
    expect(in3D.payload.flame).toEqual(flame3D)
    expect(in3D.payload.animation).toBeUndefined()
    await closeShareLink(page)

    await page.getByTitle('Switch to 2D').click()
    expect(await flameOf(page)).toEqual(flame2D)
    const back = await shareLink(page)
    expect(keyframesOf(back.payload)).toEqual(animation.tracks)
    await closeShareLink(page)
  })

  test('one Undo takes the switch back, flame and tracks', async ({ page }) => {
    await openWorkspace(page, { payload: { flame, animation } })
    await stopPlayback(page)
    const flame2D = await flameOf(page)

    await page.getByTitle('Switch to 3D').click()
    expect((await flameOf(page)).renderSettings.dimensions).toBe(3)
    await expectOneUndoBringsBack(page, flame2D, animation)
  })
})

test.describe('New Flame', () => {
  test('starts without the tracks, and one Undo brings them back', async ({
    page,
  }) => {
    await openWorkspace(page, { payload: { flame, animation } })
    await stopPlayback(page)
    const before = await flameOf(page)

    await page.getByRole('button', { name: 'New Flame' }).click()
    expect(await flameOf(page)).not.toEqual(before)
    expect(await animationNow(page)).toBeUndefined()
    await expectOneUndoBringsBack(page, before, animation)
  })
})
