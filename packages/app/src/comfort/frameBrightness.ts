// The limit on the whole frame's brightness: rule 2 of the eye-comfort
// research, held on the light the canvas shows rather than on any one
// setting. While the music drives the flame, the mean relative luminance of
// the picture may move at most a preset's range inside any 500 ms, whatever
// moves it: several settings on one beat, or a shape that grows across a
// bright flame. The colour pass grades each frame as it always has, then
// scales its finished colour by one factor in linear light
// (flame/colorGrading.ts). `limitFrame` keeps the frames shown in the last
// 500 ms and says what light the new one must show. `nearerScale` closes in on
// the factor that shows it, on the light of a grid of the frame's own texels
// (flame/frameBrightnessPass.ts): dimming is exact on any background, and a
// lift, which clips at white, never lands over its aim. They run on the GPU in
// the frame they limit, nothing read back, and on the CPU in their tests.
import { linearToSrgb, srgbToLinear } from '@typegpu/color'
import { tgpu } from 'typegpu'
import { arrayOf, f32, struct, u32, vec2f, vec3f } from 'typegpu/data'
import { clamp, dot, fract, max, min, mul } from 'typegpu/std'
import type { Infer } from 'typegpu/data'

/**
 * The texels a frame is measured at: a fixed grid, so the measure costs the
 * same on any canvas.
 */
export const FRAME_GRID = { columns: 256, rows: 144 } as const

/**
 * How far inside its range the limit holds a frame's measured luminance, for
 * the grid's error against every pixel of the canvas. From one frame of a
 * window to another that error moves by under 0.001 in 999 pairs of 1,000 and
 * by 0.0016 at most (28,670 frames of music on black, white and colour).
 */
export const FRAME_ESTIMATE_MARGIN = 0.0015

/**
 * Frames the window can hold: 500 ms at 240 Hz is 120. More frames than
 * this in one window drop the oldest early.
 */
export const FRAME_HISTORY_LENGTH = 128

/**
 * The strongest lift. A fall it cannot hold shows at this lift, and the way
 * back up is held: the window anchors on the frame before.
 */
export const LIGHT_LIFT_END = 4

/**
 * Steps from the first guess to the factor. Six bring a lift within 0.00001 of
 * its aim on real pictures, Paint mode's flat colours included; dimming takes
 * none.
 */
export const SCALE_STEPS = 6

/**
 * A frame leaves the window this long after the window's length. Frame times
 * come from the clock when each colour pass is recorded, which runs a
 * fraction of a millisecond off the time the frame reaches the screen; half a
 * 60 Hz frame covers that, and keeps a frame a little longer, never shorter.
 */
const WINDOW_SLACK_SECONDS = 0.008

/** What the colour pass does with the limit this frame. */
export const FRAME_STEP = {
  /** Limit: the factor nearest 1 that keeps the window's range. */
  limit: 0,
  /** Show at the factor the last frame had and move the window by the light this one adds. */
  rebase: 1,
  /** Start over: factor 1 and an empty window. */
  reset: 2,
} as const

/** What the canvas shows of a frame. */
export const FrameLight = struct({
  /** The factor on its light: 1 unless the music is held. */
  scale: f32,
  /** Its mean relative luminance at that factor; under 0 while no limit runs. */
  light: f32,
})

/** A canvas with no limit on it: its colours go out as graded. */
export const UNLIMITED = { scale: 1, light: -1 } as const

/** The frames shown before this one in the last window, oldest first, in a ring, and what they ask of it. */
export const FrameHistory = struct({
  /** The light this frame must show; under 0, whatever it shows at `scale`. */
  aim: f32,
  /** The factor this frame is shown at, or the first guess at the one that shows `aim`. */
  scale: f32,
  /** 1 when this frame moves the window by the light it adds. */
  rebased: u32,
  /** Where the oldest frame sits in the ring. */
  head: u32,
  count: u32,
  /** Each frame's mean relative luminance, as shown. */
  lum: arrayOf(f32, FRAME_HISTORY_LENGTH),
  /** Seconds since each frame left the screen; 0 for the one this frame replaces. */
  gone: arrayOf(f32, FRAME_HISTORY_LENGTH),
})

export type FrameHistoryValue = Infer<typeof FrameHistory>

export const FrameStep = struct({
  /** One of `FRAME_STEP`. */
  mode: u32,
  /** Since the frame before was shown. */
  seconds: f32,
  /** The preset's `frameLuminanceRange`. */
  range: f32,
  /** The preset's `frameLuminanceSeconds`. */
  window: f32,
})

export type FrameStepValue = Infer<typeof FrameStep>

/** The relative luminance of a colour in linear light (WCAG). */
export const luminance = tgpu.fn(
  [vec3f],
  f32,
)((light) => {
  'use gpu'
  return dot(light, vec3f(0.2126, 0.7152, 0.0722))
})

/**
 * `colour`, a gamma-encoded sRGB colour from 0 to 1, with its light scaled by
 * `scale`: decoded, scaled, clipped at white and encoded again. Under 1 it
 * dims the light of every colour by exactly that factor, white included; the
 * colour pass applies it to every texel it draws.
 */
export const scaleLight = tgpu.fn(
  [vec3f, f32],
  vec3f,
)((colour, scale) => {
  'use gpu'
  const encoded = clamp(colour, vec3f(0.0), vec3f(1.0))
  return linearToSrgb(min(mul(srgbToLinear(encoded), scale), vec3f(1.0)))
})

/**
 * Up to half a level of an 8-bit canvas either way, in a fixed pattern over
 * its pixels (interleaved gradient noise). Near white one level is 0.9 % of
 * full light, so a thin haze over a wide area can show half of that off its
 * grade, and move by it from one frame to the next. Spread like this its mean
 * lands on the light the frame limit measured. Black and white stay as they are.
 */
export const dither = tgpu.fn(
  [vec2f],
  f32,
)((pixel) => {
  'use gpu'
  const wave = dot(pixel, vec2f(0.06711056, 0.00583715))
  return (fract(52.9829189 * fract(wave)) - 0.5) / 255
})

/** An empty window, factor 1: what the limit starts from. */
export function emptyFrameHistory(): FrameHistoryValue {
  return FrameHistory({
    aim: -1,
    scale: 1,
    rebased: 0,
    head: 0,
    count: 0,
    lum: Array.from({ length: FRAME_HISTORY_LENGTH }, () => 0),
    gone: Array.from({ length: FRAME_HISTORY_LENGTH }, () => 0),
  })
}

/**
 * The window once `last`, the frame shown before, has left the screen and
 * joined it. A rebased frame first moves every frame before it by the light
 * it added. Frames gone longer than the window drop out; the one that joins
 * never does, however long it stayed on screen.
 */
const joinWindow = tgpu.fn(
  [FrameHistory, FrameLight, FrameStep],
  FrameHistory,
)((history, last, step) => {
  'use gpu'
  const next = FrameHistory(history)
  let added = f32(0)
  if (next.rebased === 1 && next.count > 0) {
    const newest = (next.head + next.count - 1) % FRAME_HISTORY_LENGTH
    added = last.light - next.lum[newest]!
  }
  for (let j = u32(0); j < next.count; j++) {
    const i = (next.head + j) % FRAME_HISTORY_LENGTH
    next.lum[i] = next.lum[i]! + added
    next.gone[i] = next.gone[i]! + step.seconds
  }
  let dropping = true
  for (let j = u32(0); j < FRAME_HISTORY_LENGTH; j++) {
    if (
      dropping &&
      next.count > 0 &&
      (next.count === FRAME_HISTORY_LENGTH ||
        next.gone[next.head]! > step.window + WINDOW_SLACK_SECONDS)
    ) {
      next.head = (next.head + 1) % FRAME_HISTORY_LENGTH
      next.count = next.count - 1
    } else {
      dropping = false
    }
  }
  const slot = (next.head + next.count) % FRAME_HISTORY_LENGTH
  next.lum[slot] = last.light
  next.gone[slot] = 0
  next.count = next.count + 1
  return next
})

/**
 * What the window asks of a new frame of mean luminance `light`,
 * `step.seconds` after `last` was shown.
 *
 * Every frame shown in the last window bounds the new one from both sides:
 * it lands in [brightest - range, darkest + range], so no two frames on
 * screen inside any window are further apart than the range. The frame
 * before always counts, however long it stayed: after a stall the next frame
 * still may not jump. Inside the bounds the factor is 1; outside them the
 * frame aims for the nearer one. The frame before anchors bounds that cross:
 * after a fall no lift could hold the light may rise by the range and no
 * further, and after a switch to a narrower preset the frame may stay where
 * it is.
 *
 * A rebase shows the frame at the factor the last one had and moves every
 * frame in the window by the light this one adds: an edit, a timeline or a
 * paused track's picture changing on its own shows at once, and the music
 * stays held from where it is. A reset starts over at factor 1; the first
 * frame of all is one.
 */
export const limitFrame = tgpu.fn(
  [FrameHistory, FrameLight, f32, FrameStep],
  FrameHistory,
)((history, last, light, step) => {
  'use gpu'
  let next = FrameHistory(history)
  if (step.mode === FRAME_STEP.reset) {
    next.head = 0
    next.count = 0
  } else {
    next = joinWindow(history, last, step)
  }
  next.aim = -1
  next.scale = 1
  next.rebased = 0
  if (step.mode === FRAME_STEP.rebase) {
    next.scale = last.scale
    next.rebased = 1
  } else if (next.count > 0) {
    let darkest = last.light
    let brightest = last.light
    for (let j = u32(0); j < next.count; j++) {
      const i = (next.head + j) % FRAME_HISTORY_LENGTH
      darkest = min(darkest, next.lum[i]!)
      brightest = max(brightest, next.lum[i]!)
    }
    const top = max(darkest + step.range, last.light)
    const bottom = min(brightest - step.range, last.light)
    if (light > top) {
      next.aim = top
    } else if (light < bottom) {
      next.aim = bottom
    }
    if (next.aim >= 0) {
      next.scale = min(next.aim / max(light, 1e-6), LIGHT_LIFT_END)
    }
  }
  return next
})

/**
 * A step from `scale` toward the factor that shows `aim`, along the line that
 * touches the frame's light there: `light` at `scale`, moving by `slope`. A
 * lift adds ever less light as more of the picture clips at white, so that
 * line runs over the light on both sides: a step from under the aim lands
 * under it again, closer, and the light a frame shows never passes its aim.
 * `limitFrame`'s first guess is under it for a lift and right on it for
 * dimming. With no aim the factor stands.
 */
export const nearerScale = tgpu.fn(
  [f32, f32, f32, f32],
  f32,
)((aim, scale, light, slope) => {
  'use gpu'
  if (aim < 0) {
    return scale
  }
  return clamp(scale + (aim - light) / max(slope, 1e-6), 0, LIGHT_LIFT_END)
})
