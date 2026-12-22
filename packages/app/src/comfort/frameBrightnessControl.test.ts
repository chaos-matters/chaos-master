// Pins what each colour pass does with the frame brightness limit: the live
// canvas limits frames the music moved, rebases frames an edit, a timeline or
// a paused track moved, holds during a capture and is off with no overlay;
// an export steps once per output frame at its final image.
import { describe, expect, it } from 'vitest'
import { COMFORT_CAPS } from './comfortPresets'
import { FRAME_ESTIMATE_MARGIN, FRAME_STEP } from './frameBrightness'
import { createExportFrameBrightness, createLiveFrameBrightness, } from './frameBrightnessControl'
import type { FrameBrightnessControl, FrameBrightnessDraw, FrameDrawInfo, } from './frameBrightnessControl'

function live(
  overrides: Partial<Parameters<typeof createLiveFrameBrightness>[0]> = {},
) {
  const state = {
    overlay: true,
    running: true,
    authored: 0,
    capturing: false,
    exporting: undefined as FrameBrightnessControl | undefined,
  }
  const control = createLiveFrameBrightness({
    overlay: () => state.overlay,
    running: () => state.running,
    authored: () => state.authored,
    preset: () => 'standard',
    capturing: () => state.capturing,
    exporting: () => state.exporting,
    ...overrides,
  })
  return { state, control }
}

const at = (
  nowMs: number,
  more: Partial<FrameDrawInfo> = {},
): FrameDrawInfo => ({
  nowMs,
  final: false,
  timelineFrame: undefined,
  ...more,
})

function mode(draw: FrameBrightnessDraw): number | string {
  return typeof draw === 'string' ? draw : draw.mode
}

describe('the live frame brightness control', () => {
  it('starts over on the first frame of an overlay, then limits in real time', () => {
    const { control } = live()
    expect(mode(control.draw(at(1000)))).toBe(FRAME_STEP.reset)
    const next = control.draw(at(1016))
    expect(next).toEqual({
      mode: FRAME_STEP.limit,
      seconds: 0.016,
      range: COMFORT_CAPS.standard.frameLuminanceRange - FRAME_ESTIMATE_MARGIN,
      window: COMFORT_CAPS.standard.frameLuminanceSeconds,
    })
  })

  it('is off without an overlay, and starts over when one comes back', () => {
    const { state, control } = live()
    control.draw(at(0))
    control.draw(at(16))
    state.overlay = false
    expect(control.draw(at(32))).toBe('off')
    state.overlay = true
    expect(mode(control.draw(at(48)))).toBe(FRAME_STEP.reset)
  })

  it('rebases the frame an edit changed, and limits the next', () => {
    const { state, control } = live()
    control.draw(at(0))
    state.authored = 1
    expect(mode(control.draw(at(16)))).toBe(FRAME_STEP.rebase)
    expect(mode(control.draw(at(32)))).toBe(FRAME_STEP.limit)
  })

  it('rebases every frame while the track is paused', () => {
    const { state, control } = live()
    control.draw(at(0))
    state.running = false
    expect(mode(control.draw(at(16)))).toBe(FRAME_STEP.rebase)
    expect(mode(control.draw(at(32)))).toBe(FRAME_STEP.rebase)
    state.running = true
    expect(mode(control.draw(at(48)))).toBe(FRAME_STEP.limit)
  })

  it('rebases a frame the timeline posed at another frame', () => {
    const { control } = live()
    control.draw(at(0, { timelineFrame: 3 }))
    expect(mode(control.draw(at(16, { timelineFrame: 3 })))).toBe(
      FRAME_STEP.limit,
    )
    expect(mode(control.draw(at(32, { timelineFrame: 4 })))).toBe(
      FRAME_STEP.rebase,
    )
  })

  it('holds the factor while a still export or a share picture takes the canvas', () => {
    const { state, control } = live()
    control.draw(at(0))
    state.capturing = true
    expect(control.draw(at(16))).toBe('hold')
  })

  it('hands the canvas to the export drawing on it', () => {
    const exporting: FrameBrightnessControl = { draw: () => 'hold' }
    const { state, control } = live()
    control.draw(at(0))
    state.exporting = exporting
    expect(control.draw(at(16))).toBe('hold')
    state.exporting = undefined
    // The live view starts over after it.
    expect(mode(control.draw(at(32)))).toBe(FRAME_STEP.reset)
  })
})

describe('the export frame brightness control', () => {
  function exporting() {
    const frame = { index: 0, authoredChanged: false }
    const control = createExportFrameBrightness({
      fps: 24,
      preset: 'subtle',
      frame: () => frame,
    })
    return { frame, control }
  }

  it('steps once per output frame, at its final image, 1 / fps long', () => {
    const { frame, control } = exporting()
    // Progress presents and motion blur sub-frames hold the factor.
    expect(control.draw(at(0))).toBe('hold')
    expect(mode(control.draw(at(5, { final: true })))).toBe(FRAME_STEP.reset)
    // The same frame drawn again holds.
    expect(control.draw(at(9, { final: true }))).toBe('hold')
    frame.index = 1
    expect(control.draw(at(20))).toBe('hold')
    expect(control.draw(at(400, { final: true }))).toEqual({
      mode: FRAME_STEP.limit,
      seconds: 1 / 24,
      range: COMFORT_CAPS.subtle.frameLuminanceRange - FRAME_ESTIMATE_MARGIN,
      window: COMFORT_CAPS.subtle.frameLuminanceSeconds,
    })
  })

  it('rebases an output frame whose flame the timeline changed', () => {
    const { frame, control } = exporting()
    control.draw(at(0, { final: true }))
    frame.index = 1
    frame.authoredChanged = true
    expect(mode(control.draw(at(10, { final: true })))).toBe(FRAME_STEP.rebase)
  })
})
