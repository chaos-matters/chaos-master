// Pins what the canvas's brightness limit learns from the rendered flame: a
// new frame of music is limited, an edit under a standing overlay rebases, a
// paused overlay rebases, no overlay is off, and a main-canvas export without
// music switches the limit off for its frames. And the zoom factor the
// cameras draw at, and which devices may draw a smaller picture to the music.
import { createRoot, createSignal } from 'solid-js'
import { createStore } from 'solid-js/store'
import { afterEach, describe, expect, it } from 'vitest'
import { FRAME_STEP } from '@/comfort/frameBrightness'
import { examples } from '@/flame/examples'
import { setAnimationExportRunning, setExportFrameBrightness, setExportQuality, } from '@/flame/renderStats'
import { deepClone } from './clone'
import { createRenderedFlame } from './renderedFlame'
import type { AudioTargetValue } from './audioMapping'
import type { FrameBrightnessControl, FrameBrightnessDraw, } from '@/comfort/frameBrightnessControl'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { HardwareTier } from '@/utils/hardwareTier'

const exposureAt = (value: number): AudioTargetValue[] => [
  { target: { kind: 'renderSetting', param: 'exposure' }, value },
]

function setup() {
  return createRoot((dispose) => {
    const [flame, setFlame] = createStore<FlameDescriptor>(
      deepClone(examples.initExample),
    )
    const [values, setValues] = createSignal<AudioTargetValue[]>()
    const [running, setRunning] = createSignal(true)
    const rendered = createRenderedFlame(() => flame, values)
    rendered.followRunning(running)
    let now = 0
    /** A canvas that draws the flame, 16 ms after whichever drew last. */
    const canvas = () => {
      const control = rendered.frameBrightness()
      return (): FrameBrightnessDraw => {
        rendered()
        now += 16
        return control.draw({
          nowMs: now,
          final: false,
          timelineFrame: undefined,
        })
      }
    }
    return {
      rendered,
      setFlame,
      setValues,
      setRunning,
      canvas,
      draw: canvas(),
      dispose,
    }
  })
}

const mode = (draw: FrameBrightnessDraw) =>
  typeof draw === 'string' ? draw : draw.mode

afterEach(() => {
  setAnimationExportRunning(false)
  setExportFrameBrightness(undefined)
  setExportQuality(undefined)
})

describe('the rendered flame tells the brightness limit', () => {
  it('to limit each new frame of music, and to rebase an edit under it', () => {
    const t = setup()
    expect(t.draw()).toBe('off')
    t.setValues(exposureAt(0.2))
    expect(mode(t.draw())).toBe(FRAME_STEP.reset)
    t.setValues(exposureAt(0.3))
    expect(mode(t.draw())).toBe(FRAME_STEP.limit)
    t.setFlame('renderSettings', 'exposure', 1)
    expect(mode(t.draw())).toBe(FRAME_STEP.rebase)
    t.setValues(exposureAt(0.4))
    expect(mode(t.draw())).toBe(FRAME_STEP.limit)
    t.dispose()
  })

  it('to rebase while the track is paused, and to switch off with the overlay', () => {
    const t = setup()
    t.setValues(exposureAt(0.2))
    t.draw()
    t.setRunning(false)
    expect(mode(t.draw())).toBe(FRAME_STEP.rebase)
    t.setValues(undefined)
    expect(t.draw()).toBe('off')
    t.dispose()
  })

  it('to hold while a still export takes the canvas', () => {
    const t = setup()
    t.setValues(exposureAt(0.2))
    t.draw()
    setExportQuality(0.9)
    expect(t.draw()).toBe('hold')
    t.dispose()
  })

  it('of each canvas apart: a duel shows the flame while the canvas under it still draws', () => {
    const t = setup()
    const [workspace, seat] = [t.canvas(), t.canvas()]
    t.setValues(exposureAt(0.2))
    expect(mode(workspace())).toBe(FRAME_STEP.reset)
    expect(mode(seat())).toBe(FRAME_STEP.reset)
    t.setValues(exposureAt(0.3))
    // Two draws apart, each on its own clock.
    expect(workspace()).toMatchObject({
      mode: FRAME_STEP.limit,
      seconds: 0.032,
    })
    expect(seat()).toMatchObject({ mode: FRAME_STEP.limit, seconds: 0.032 })
    // An edit rebases a frame of both.
    t.setFlame('renderSettings', 'exposure', 1)
    expect(mode(workspace())).toBe(FRAME_STEP.rebase)
    expect(mode(seat())).toBe(FRAME_STEP.rebase)
    t.dispose()
  })

  it('to switch off for a main-canvas export without music, and to follow one with', () => {
    const t = setup()
    t.setValues(exposureAt(0.2))
    t.draw()
    setAnimationExportRunning(true)
    expect(t.draw()).toBe('off')
    const exporting: FrameBrightnessControl = { draw: () => 'hold' }
    setExportFrameBrightness(exporting)
    expect(t.draw()).toBe('hold')
    t.dispose()
  })
})

describe('the zoom the music makes of the flame', () => {
  const zoomAt = (value: number): AudioTargetValue[] => [
    { target: { kind: 'renderSetting', param: 'zoom' }, value },
  ]

  it('is a factor on the flame own zoom, and 1 without a zoom row', () => {
    createRoot((dispose) => {
      const flame = deepClone(examples.initExample)
      const own = flame.renderSettings.camera.zoom
      const [values, setValues] = createSignal<AudioTargetValue[]>()
      const rendered = createRenderedFlame(() => flame, values)
      expect(rendered.zoomFactor()).toBe(1)
      setValues(exposureAt(0.3))
      expect(rendered.zoomFactor()).toBe(1)
      setValues(zoomAt(own * 1.25))
      expect(rendered.zoomFactor()).toBeCloseTo(1.25, 12)
      dispose()
    })
  })

  it('is 1 while a main-canvas export draws its own frames', () => {
    createRoot((dispose) => {
      const flame = deepClone(examples.initExample)
      const [values] = createSignal(
        zoomAt(flame.renderSettings.camera.zoom * 1.25),
      )
      const rendered = createRenderedFlame(() => flame, values)
      setAnimationExportRunning(true)
      expect(rendered.zoomFactor()).toBe(1)
      dispose()
    })
  })
})

describe('the music in the flame', () => {
  const tiers: [HardwareTier | null, boolean][] = [
    [null, true],
    ['low', true],
    ['mid', true],
    ['high', false],
    ['ultra', false],
  ]
  it.each(tiers)(
    'on tier %s, may be drawn smaller if the canvas is too slow: %s',
    (tier, may) => {
      createRoot((dispose) => {
        const rendered = createRenderedFlame(
          () => examples.initExample,
          () => exposureAt(1),
        )
        rendered.followRunning(
          () => true,
          () => tier,
        )
        expect(rendered.musicFrame() !== undefined).toBe(may)
        dispose()
      })
    },
  )

  it('is another frame for each of the music, the same under an edit, and none while it is paused', () => {
    const { rendered, setFlame, setValues, setRunning, dispose } = setup()
    const frame = () => {
      rendered()
      return rendered.musicFrame()!()
    }
    setValues(exposureAt(1))
    const first = frame()
    expect(first).toBeDefined()
    setFlame('renderSettings', 'exposure', 0.3)
    expect(frame()).toBe(first)
    setValues(exposureAt(1))
    expect(frame()).not.toBe(first)
    setRunning(false)
    expect(frame()).toBeUndefined()
    dispose()
  })
})
