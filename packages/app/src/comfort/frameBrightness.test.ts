// Pins the limit on the whole frame's brightness, run on the CPU frame by
// frame as its GPU passes run it: dimming exact on any background, a lift
// that lands on its aim and never over it, the window of the last 500 ms,
// the frame before counting and anchoring bounds that cross, a rebase that
// moves the window, a reset, and the strongest lift when none reaches it.
import { tgpu } from 'typegpu'
import { vec2f, vec3f } from 'typegpu/data'
import { describe, expect, it } from 'vitest'
import { COMFORT_CAPS, COMFORT_PRESETS } from './comfortPresets'
import { dither, emptyFrameHistory, FRAME_HISTORY_LENGTH, FRAME_STEP, FrameLight, LIGHT_LIFT_END, limitFrame, nearerScale, SCALE_STEPS, scaleLight, UNLIMITED, } from './frameBrightness'

const WINDOW = 0.5
const FRAME = 1 / 60

/** Each texel's linear luminance, from 0 to 1. */
type Picture = readonly number[]

/** A picture of one grey: it lifts without clipping up to white. */
const grey = (light: number): Picture => [light]

/** White over `share` of black: no lift brightens it. */
const white = (share: number): Picture => lit(share, 1)

/** One light over `share` of black. */
const lit = (share: number, light: number): Picture =>
  Array.from({ length: 1000 }, (_, i) => (i < share * 1000 ? light : 0))

const mean = (values: Picture) =>
  values.reduce((sum, v) => sum + v, 0) / values.length

/** The light a picture shows at factor `scale`, clipped at white, and how fast the factor moves it there. */
function read(picture: Picture, scale: number) {
  return {
    light: mean(picture.map((t) => Math.min(t * scale, 1))),
    slope: mean(picture.map((t) => (t * scale < 1 ? t : 0))),
  }
}

/**
 * The limit of one canvas. `show` draws a picture as flame/frameBrightnessPass.ts
 * does, `seconds` after the one before, and returns the light on screen. The
 * first is a reset, as the canvas's control asks for.
 */
function canvas(range = COMFORT_CAPS.standard.frameLuminanceRange) {
  let history = emptyFrameHistory()
  let shown: ReturnType<typeof FrameLight> | undefined
  return {
    show(
      picture: Picture,
      options: { seconds?: number; mode?: number; range?: number } = {},
    ): number {
      const mode = shown ? FRAME_STEP.limit : FRAME_STEP.reset
      const step = { mode, seconds: FRAME, range, window: WINDOW, ...options }
      const last = shown ?? FrameLight(UNLIMITED)
      history = limitFrame(history, last, read(picture, 1).light, step)
      let scale = history.scale
      for (let i = 0; i < SCALE_STEPS; i++) {
        const { light, slope } = read(picture, scale)
        scale = nearerScale(history.aim, scale, light, slope)
      }
      shown = FrameLight({ scale, light: read(picture, scale).light })
      return shown.light
    },
    /** The factor the last frame shows at. */
    scale: () => shown!.scale,
    /** The frames in the window, the one on screen not among them. */
    window: () => history.count,
  }
}

/** The widest swing on screen inside any window: each frame and the ones still showing in the window before it. */
function worstSwing(out: readonly number[], seconds: number): number {
  let worst = 0
  const span = Math.floor(WINDOW / seconds + 1e-9) + 1
  for (let k = 1; k < out.length; k++) {
    for (let i = Math.max(0, k - span); i < k; i++) {
      worst = Math.max(worst, Math.abs(out[k]! - out[i]!))
    }
  }
  return worst
}

describe('the frame brightness limit', () => {
  it('shows a first frame as asked, at factor 1', () => {
    const c = canvas()
    expect(c.show(grey(0.3))).toBeCloseTo(0.3, 6)
    expect(c.scale()).toBe(1)
  })

  it('keeps factor 1 while the frame stays inside the window', () => {
    const c = canvas()
    c.show(grey(0.3))
    expect(c.show(grey(0.34))).toBeCloseTo(0.34, 6)
    expect(c.scale()).toBe(1)
  })

  it('dims a frame that would rise out of the window onto its edge, exactly', () => {
    const c = canvas()
    c.show(grey(0.3))
    expect(c.show(grey(0.4))).toBeCloseTo(0.345, 6)
    expect(c.scale()).toBeCloseTo(0.345 / 0.4, 6)
  })

  it('holds a picture on white by dimming it: more light never means a darker frame', () => {
    // On a light background more exposure covers more white and darkens the
    // picture, so no setting of the flame's own moves its light one way. A
    // factor on the light under 1 dims every texel, white included.
    const c = canvas()
    c.show(white(0.5))
    expect(c.show(white(0.9))).toBeCloseTo(0.545, 6)
    expect(c.scale()).toBeCloseTo(0.545 / 0.9, 6)
  })

  it('lifts a frame that would fall out of the window to its edge, with the least lift', () => {
    const c = canvas()
    c.show(grey(0.3))
    expect(c.show(grey(0.2))).toBeCloseTo(0.255, 6)
    expect(c.scale()).toBeCloseTo(1.275, 5)
  })

  it('lands a lift on its aim and never over it, however much of the picture clips at white', () => {
    const flats = [0.9, 0.62, 0.41, 0.27, 0.05, 0.02]
    for (const from of [0.46, 0.52, 0.58, 0.66, 0.74]) {
      const c = canvas()
      c.show(grey(from))
      const aim = from - COMFORT_CAPS.standard.frameLuminanceRange
      const light = c.show(flats)
      expect(light).toBeLessThanOrEqual(aim + 1e-6)
      expect(light).toBeCloseTo(aim, 5)
    }
  })

  it.each(
    COMFORT_PRESETS.flatMap((p) =>
      [30, 60, 144].map((fps) => [p, fps] as const),
    ),
  )(
    'holds a slow square wave of 0.2 to 0.4 inside the %s range at %i fps',
    (preset, fps) => {
      const range = COMFORT_CAPS[preset].frameLuminanceRange
      const c = canvas(range)
      const out = Array.from({ length: fps * 6 }, (_, i) =>
        c.show(grey(Math.floor(i / (fps * 1.5)) % 2 === 0 ? 0.2 : 0.4), {
          seconds: 1 / fps,
        }),
      )
      expect(worstSwing(out, 1 / fps)).toBeLessThanOrEqual(range + 1e-6)
      // And it moves: the wave is held, not frozen.
      expect(Math.max(...out) - Math.min(...out)).toBeGreaterThan(range)
    },
  )

  it('counts the frame before however long it stayed on screen', () => {
    const c = canvas()
    c.show(grey(0.3))
    // Five seconds later, after a stall, the next frame still may not jump.
    expect(c.show(grey(0.6), { seconds: 5 })).toBeCloseTo(0.345, 6)
    expect(c.window()).toBe(1)
  })

  it('forgets a frame once it left the screen more than 500 ms ago', () => {
    const c = canvas()
    c.show(grey(0.3))
    c.show(grey(0.34), { seconds: 0.3 })
    // 0.3 left the screen 0.3 s ago: it still bounds from below.
    expect(c.show(grey(0.4), { seconds: 0.3 })).toBeCloseTo(0.345, 6)
    // Now 0.55 s ago: only the 0.34 and 0.345 frames bound this one.
    expect(c.show(grey(0.4), { seconds: 0.25 })).toBeCloseTo(0.385, 6)
  })

  it('keeps a frame a few milliseconds past the window, never shorter', () => {
    const c = canvas()
    c.show(grey(0.3))
    c.show(grey(0.34), { seconds: 0.1 })
    // 0.3 left the screen 0.505 s ago by the clock the passes are timed on,
    // which can run a fraction of a millisecond off the screen's: it still
    // counts, so this frame may rise to 0.345, not the 0.385 the second allows.
    expect(c.show(grey(0.4), { seconds: 0.505 })).toBeCloseTo(0.345, 6)
  })

  it('keeps the factor on a rebase and moves the window by the light the change adds', () => {
    const c = canvas()
    c.show(grey(0.3))
    c.show(grey(0.4))
    const held = c.scale()
    // An edit adds light: shown at once, at the factor the music had.
    const at = c.show(grey(0.7), { mode: FRAME_STEP.rebase })
    expect(c.scale()).toBe(held)
    expect(at).toBeCloseTo(0.7 * held, 6)
    // The window moved with it: its darker frame now stands 0.045 under this
    // one, so the next frame may rise no further than this one shows.
    expect(c.show(grey(0.9))).toBeCloseTo(at, 6)
  })

  it('moves the window by every rebase in a row', () => {
    const c = canvas()
    c.show(grey(0.3))
    c.show(grey(0.34))
    c.show(grey(0.5), { mode: FRAME_STEP.rebase })
    c.show(grey(0.6), { mode: FRAME_STEP.rebase })
    // 0.3 moved up by 0.26 in all: the next frame may show 0.605.
    expect(c.show(grey(0.9))).toBeCloseTo(0.605, 6)
  })

  it('starts over on a reset: factor 1 and nothing in the window', () => {
    const c = canvas()
    c.show(grey(0.3))
    c.show(grey(0.6))
    expect(c.show(grey(0.9), { mode: FRAME_STEP.reset })).toBeCloseTo(0.9, 6)
    expect(c.scale()).toBe(1)
    expect(c.window()).toBe(0)
  })

  it('takes the strongest lift when none reaches the window', () => {
    const c = canvas()
    c.show(grey(0.4))
    // The shape leaves the picture: a twentieth of it lit, and the strongest
    // lift brings it to a fifth.
    expect(c.show(grey(0.05))).toBeCloseTo(0.05 * LIGHT_LIFT_END, 6)
    expect(c.scale()).toBe(LIGHT_LIFT_END)
  })

  it('lets the light rise again by the range after a fall no lift could hold, and no further', () => {
    const c = canvas()
    c.show(white(0.4))
    expect(c.show(white(0.1))).toBeCloseTo(0.1, 6)
    // The window spans 0.1 to 0.4 now. The way back up is held from the
    // frame before, not let straight back to the brightest.
    expect(c.show(grey(0.4))).toBeCloseTo(0.145, 6)
  })

  it('does not climb while it lifts and dims frames onto a light it may only keep', () => {
    // A fall no lift could hold leaves the window's frames so far apart that
    // each frame may only keep the light of the one before. A lift that lands
    // a little over it would be the light the next frame keeps, and so on up.
    const c = canvas()
    c.show(white(0.6))
    c.show(white(0.2))
    expect(c.show(white(0.9))).toBeCloseTo(0.245, 6)
    for (let k = 0; k < 7; k++) {
      expect(c.show(lit(0.25 + 0.003 * k, 0.9))).toBeCloseTo(0.245, 5)
      expect(c.show(white(0.9))).toBeCloseTo(0.245, 5)
    }
  })

  it('holds a frame next to the frame before after a switch to a narrower preset', () => {
    // Intense lets these two through; Subtle then may not widen them.
    const range = COMFORT_CAPS.subtle.frameLuminanceRange
    const wide = () => {
      const c = canvas(COMFORT_CAPS.intense.frameLuminanceRange)
      c.show(grey(0.3))
      c.show(grey(0.38))
      return c
    }
    // A fall to 0.3 would drop 0.08 from the frame before: held at 0.35.
    expect(wide().show(grey(0.3), { range })).toBeCloseTo(0.35, 6)
    // A rise would widen the window: the frame stays where it is.
    expect(wide().show(grey(0.5), { range })).toBeCloseTo(0.38, 6)
  })

  it('drops the oldest frame when more frames than it holds fall in one window', () => {
    const c = canvas()
    c.show(grey(0.3))
    for (let i = 0; i < FRAME_HISTORY_LENGTH + 10; i++) {
      c.show(grey(0.34), { seconds: 1e-4 })
    }
    expect(c.window()).toBe(FRAME_HISTORY_LENGTH)
    // The first frame is out: the light may rise from 0.34.
    expect(c.show(grey(0.6), { seconds: 1e-4 })).toBeCloseTo(0.385, 6)
  })
})

/** WCAG relative luminance of a gamma-encoded sRGB colour. */
function luminanceOf(c: { x: number; y: number; z: number }): number {
  const linear = (v: number) =>
    v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  return 0.2126 * linear(c.x) + 0.7152 * linear(c.y) + 0.0722 * linear(c.z)
}

describe('the light on a canvas of 8 bits', () => {
  it('is dithered, so a wide even area keeps the light it was graded to', () => {
    const linear = (c: number) =>
      c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    const level = (c: number) =>
      Math.round(Math.min(Math.max(c, 0), 1) * 255) / 255
    const shown = (colour: number) => {
      let sum = 0
      for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
          sum += linear(level(colour + dither(vec2f(x + 0.5, y + 0.5))))
        }
      }
      return sum / 64 ** 2
    }
    // A wide, even area just under halfway between two levels: rounded alone
    // it shows 0.0043 less light than its grade.
    const colour = 250.499 / 255
    expect(linear(colour) - linear(level(colour))).toBeGreaterThan(0.004)
    expect(Math.abs(shown(colour) - linear(colour))).toBeLessThan(0.0001)
    expect(shown(0)).toBe(0)
    expect(shown(1)).toBe(1)
  })
})

describe('the factor on the light', () => {
  it.each([
    ['white', [1, 1, 1]],
    ['grey', [0.5, 0.5, 0.5]],
    ['a warm colour', [0.9, 0.35, 0.1]],
    ['black', [0, 0, 0]],
  ] as const)('dims %s by exactly its factor', (_, [r, g, b]) => {
    const colour = vec3f(r, g, b)
    for (const factor of [0.25, 0.6]) {
      expect(luminanceOf(scaleLight(colour, factor))).toBeCloseTo(
        factor * luminanceOf(colour),
        5,
      )
    }
  })

  it('lifts the light by its factor up to white, and clips there', () => {
    const half = vec3f(0.5, 0.5, 0.5)
    // Encoded grey 0.5 is linear 0.214: three times that is still under white.
    expect(luminanceOf(scaleLight(half, 3))).toBeCloseTo(
      3 * luminanceOf(half),
      5,
    )
    expect(luminanceOf(scaleLight(half, 6))).toBeCloseTo(1, 5)
    expect(luminanceOf(scaleLight(vec3f(1, 1, 1), 3))).toBeCloseTo(1, 5)
  })
})

describe('the frame brightness limit on the GPU', () => {
  it('resolves to WGSL', () => {
    const wgsl = tgpu.resolve([limitFrame, nearerScale, scaleLight], {
      names: 'strict',
    })
    expect(wgsl).toContain('fn limitFrame(')
    expect(wgsl).toContain('fn joinWindow(')
    expect(wgsl).toContain('fn nearerScale(')
    expect(wgsl).toContain('fn scaleLight(')
  })
})
