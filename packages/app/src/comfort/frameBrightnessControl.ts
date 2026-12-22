// What each colour pass does with the frame brightness limit, decided on the
// CPU: limit a frame the music moved, rebase one an edit or a timeline moved,
// hold the factor where no new frame is shown, or switch it off. The live canvas
// and the exports each own one (comfort/frameBrightness.ts has the limit).
import { COMFORT_CAPS } from './comfortPresets'
import { FRAME_ESTIMATE_MARGIN, FRAME_STEP } from './frameBrightness'
import type { ComfortPreset } from './comfortPresets'
import type { FrameStepValue } from './frameBrightness'

/**
 * One of the limit's steps; `hold` to show at the factor it has (a progress
 * present, a frame drawn twice, a still export); or `off`: factor 1.
 */
export type FrameBrightnessDraw = FrameStepValue | 'hold' | 'off'

/** What the renderer knows about the colour pass it is about to record. */
export type FrameDrawInfo = {
  /** `performance.now()` as the pass is recorded. */
  nowMs: number
  /** The final image of an export frame: every sub-frame in, at its limit. */
  final: boolean
  /** The timeline frame the flame was posed at, while a timeline drives it. */
  timelineFrame: number | undefined
}

export type FrameBrightnessControl = {
  draw(info: FrameDrawInfo): FrameBrightnessDraw
}

function stepOf(
  mode: number,
  seconds: number,
  preset: ComfortPreset,
): FrameStepValue {
  const caps = COMFORT_CAPS[preset]
  return {
    mode,
    seconds,
    range: caps.frameLuminanceRange - FRAME_ESTIMATE_MARGIN,
    window: caps.frameLuminanceSeconds,
  }
}

export type LiveFrameBrightnessOptions = {
  /** Is an audio overlay on the canvas? */
  overlay: () => boolean
  /** Is it moving? A paused track holds its last overlay still. */
  running: () => boolean
  /** Bumps when the flame under the overlay changes: an edit, an undo, a load. */
  authored: () => number
  preset: () => ComfortPreset
  /** A still export or a share picture is taking the canvas. */
  capturing: () => boolean
  /** The control of an export drawing on this canvas, while one does. */
  exporting: () => FrameBrightnessControl | undefined
}

/**
 * The live canvas's control. Every frame the music moved is limited, in real
 * time. A frame whose flame an edit, an undo, a loaded flame or a timeline
 * changed is shown at once: it rebases, so the light the change adds moves
 * the window. On a paused track every frame rebases, so the limit holds the
 * factor it had and follows the picture. With no overlay the limit is off and
 * the factor is 1, and the next overlay starts over.
 */
export function createLiveFrameBrightness(
  options: LiveFrameBrightnessOptions,
): FrameBrightnessControl {
  let on = false
  let lastMs = 0
  let lastAuthored = 0
  let lastTimelineFrame: number | undefined
  return {
    draw(info) {
      const exporting = options.exporting()
      if (exporting) {
        on = false
        return exporting.draw(info)
      }
      if (!options.overlay()) {
        on = false
        return 'off'
      }
      if (options.capturing()) return 'hold'
      const authored = options.authored()
      let mode: number = FRAME_STEP.limit
      if (!on) mode = FRAME_STEP.reset
      else if (
        !options.running() ||
        authored !== lastAuthored ||
        info.timelineFrame !== lastTimelineFrame
      ) {
        mode = FRAME_STEP.rebase
      }
      const seconds = on ? Math.max(0, (info.nowMs - lastMs) / 1000) : 0
      on = true
      lastMs = info.nowMs
      lastAuthored = authored
      lastTimelineFrame = info.timelineFrame
      return stepOf(mode, seconds, options.preset())
    },
  }
}

export type ExportFrameBrightnessOptions = {
  fps: number
  preset: ComfortPreset
  /** The output frame being drawn, and whether its flame differs from the frame before's before the music. */
  frame: () => { index: number; authoredChanged: boolean }
}

/**
 * An export's control: the limit steps once per output frame, 1 / fps long,
 * at that frame's final image. Progress presents, motion blur sub-frames and
 * a frame drawn twice hold the factor. A frame whose flame the timeline changed
 * rebases, as live.
 */
export function createExportFrameBrightness(
  options: ExportFrameBrightnessOptions,
): FrameBrightnessControl {
  let stepped: number | undefined
  return {
    draw(info) {
      const { index, authoredChanged } = options.frame()
      if (!info.final || index === stepped) return 'hold'
      const mode =
        stepped === undefined
          ? FRAME_STEP.reset
          : authoredChanged
            ? FRAME_STEP.rebase
            : FRAME_STEP.limit
      stepped = index
      return stepOf(mode, 1 / options.fps, options.preset)
    },
  }
}
