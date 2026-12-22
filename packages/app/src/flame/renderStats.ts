import { createSignal } from 'solid-js'
import { ALLOW_CAMERA_DURING_EXPORT } from '@/defaults'
import { convertMilliToSeconds } from '@/utils/convertSeconds'
import type { Accessor } from 'solid-js'
import type { FrameBrightnessControl } from '@/comfort/frameBrightnessControl'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

const { performance } = globalThis

type RenderTimings = {
  ifsMs: number
  adaptiveFilterMs: number
  colorGradingMs: number
  brightnessLimitMs: number
}

export const [renderTimings, setRenderTimings] = createSignal<RenderTimings>({
  ifsMs: 0,
  adaptiveFilterMs: 0,
  colorGradingMs: 0,
  brightnessLimitMs: 0,
})

const [accumulatedPointCount, setAccumulatedPointCount_] = createSignal(0)
const [iterationSpeedPointPerSec, setIterationSpeed] = createSignal<number>()

type AccumulationValueTime = {
  timeMs: number
  value: number
}
const ACCUMULATION_BUFFER_SIZE = 100
const accumulationValues: AccumulationValueTime[] = []

function setAccumulatedPointCountGlobal(value: number) {
  setAccumulatedPointCount_(value)
  const timeMs = performance.now()
  accumulationValues.push({ value, timeMs })
  if (accumulationValues.length > ACCUMULATION_BUFFER_SIZE) {
    accumulationValues.shift()
  }

  const first = accumulationValues[0]
  if (first) {
    const deltaTSec = convertMilliToSeconds(timeMs - first.timeMs)
    const deltaV = value - first.value
    if (deltaTSec > 0 && deltaV > 0) {
      setIterationSpeed(deltaV / deltaTSec)
    } else {
      setIterationSpeed(undefined)
    }
  }
}

export {
  accumulatedPointCount,
  setAccumulatedPointCountGlobal,
  iterationSpeedPointPerSec,
}

export const [currentQuality, setCurrentQuality] = createSignal<
  Accessor<number>
>(() => 0)

export const [qualityPointCountLimit, setQualityPointCountLimit] = createSignal<
  Accessor<number>
>(() => 0)

export const [forceDrawToScreen, setForceDrawToScreen] = createSignal(true)
export const [clearRequested, setClearRequested] = createSignal(true)

export type ExportProgress = {
  current: number
  target: number
  pointsPerSec: number
}

export const [exportProgress, setExportProgress] = createSignal<
  ExportProgress | undefined
>(undefined)

export const [exportQuality, setExportQuality] = createSignal<
  number | undefined
>(undefined)

export type AnimationExportProgress = {
  currentFrame: number
  totalFrames: number
  currentPointCount: number
  targetPointsPerFrame: number
  totalFramesComplete: number
  currentTimelineFrame: number
  startedAt: number
  status?: 'rendering' | 'encoding'
}

export const [animationExportProgress, setAnimationExportProgress] =
  createSignal<AnimationExportProgress | undefined>(undefined)

export const [animationExportRunning, setAnimationExportRunning] =
  createSignal(false)
/** Main-canvas motion blur: the workspace renderer's accumulationFraction for
 *  the sub-frame being rendered. Undefined outside a blurred export. */
export const [exportAccumulationFraction, setExportAccumulationFraction] =
  createSignal<number | undefined>(undefined)

/** The frame brightness limit of a main-canvas export with music: it steps
 *  once per output frame. Undefined without music, and outside an export. */
export const [exportFrameBrightness, setExportFrameBrightness] = createSignal<
  FrameBrightnessControl | undefined
>(undefined)

/** The frame a main-canvas export draws: the flame it started from, posed at
 *  the frame or sub-frame it renders, with that frame's music. What draws the
 *  workspace's canvas reads it, camera included; nothing else does, so the
 *  open document never holds a frame. Undefined outside such an export. */
export const [exportFrame, setExportFrame] = createSignal<
  FlameDescriptor | undefined
>(undefined)

export const [animationExportCancel, setAnimationExportCancel] = createSignal<
  (() => void) | undefined
>(undefined)

export const [forceExportNow, setForceExportNow] = createSignal(false)

/** When set to true, the in-progress image export aborts WITHOUT saving and the
 *  workspace render settings are restored (the discard counterpart to
 *  forceExportNow / "Stop & Export"). */
export const [cancelExportNow, setCancelExportNow] = createSignal(false)

/** When set to true, the animation export stops after the current frame
 *  finishes and finalizes the video with all frames rendered so far. */
export const [forceAnimationExportNow, setForceAnimationExportNow] =
  createSignal(false)

/** Opt-in (toggle in the animation render dialog, applied at export start):
 *  keep camera pan/scroll/zoom interactive during an animation export. Camera
 *  input resets the in-progress frame and bakes the user's camera into the
 *  exported video — a creative live-control mode, off by default. */
export const [cameraDuringExportEnabled, setCameraDuringExportEnabled] =
  createSignal(ALLOW_CAMERA_DURING_EXPORT)
