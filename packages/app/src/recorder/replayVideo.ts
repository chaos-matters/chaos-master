// Register every command a session may contain before building the isolated
// replay world. MainWorkspace imports the same barrel, but background exports
// must not depend on the editor having mounted first.
import '@/commands/builtins'
import { vec2f } from 'typegpu/data'
import { executeReplayCommand, preflightReplayCommand, } from '@/commands/registry'
import { qualityPresets } from '@/components/Quality/QualityPresets'
import { autoExposure3D, followAutoExposure3D } from '@/flame/autoExposure3D'
import { planGlide } from '@/flame/glide/plan'
import { glideFrameQuality, resolveGlideQuality } from '@/flame/glide/quality'
import { APART_FROM_LIVE_GLIDE } from '@/flame/glide/runtime'
import { sampleGlide } from '@/flame/glide/sample'
import { isGlideRefusal } from '@/flame/glide/types'
import { tryValidateFlame } from '@/flame/schema/flameSchema'
import { defaultTimelineConfig } from '@/flame/schema/timeline'
import { rollAfterFlyModeChange } from '@/lib/flyModeRoll'
import { deepClone } from '@/utils/clone'
import { applyTracksToFlame, getUserEndFrame, loopOptsFromConfig, resolveLoopValue, } from '@/utils/timeline'
import { glideMsForAction, glideOptionsByStep } from './glide'
import { closingHoldMs, stepGapMs } from './player'
import { createPlayheadPacer } from './playWindowPace'
import { planPlayWindows } from './playWindows'
import { paletteRestoreColorsAfterReplayCommand } from './replayPaletteState'
import { validateSession } from './schema'
import type { ReplayGlideOptions } from './glide'
import type { RecordedAction, RecordedSession, SessionViewSnapshot, TransformColorSnapshot, } from './schema'
import type { SonificationSnapshot } from './sonificationState'
import type { CommandContext } from '@/commands/types'
import type { Palette } from '@/flame/colorMap'
import type { GlidePlan, GlideQualityTier } from '@/flame/glide/types'
import type { AudioWiringSnapshot } from '@/flame/schema/audioWiring'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { TimelineSnapshot } from '@/flame/schema/timeline'
import type { HistorySetter } from '@/utils/createStoreHistory'
import type { AnimationJobSpec, ReplayVideoSpec } from '@/utils/exportJobs'

export const REPLAY_VIDEO_FPS = 24
/**
 * Artwork replays use the same landscape framing the editor is authored in.
 * Camera2D fixes the vertical world extent and widens horizontally with the
 * canvas aspect, so rendering onto a square plate crops the left and right of
 * an otherwise unchanged flame. Keep this explicit until composition presets
 * can offer deliberate fit/crop controls for square and portrait exports.
 */
export const REPLAY_VIDEO_DIMENSIONS = {
  width: 1920,
  height: 1080,
} as const
export const REPLAY_VIDEO_LEAD_IN_MS = 650
export const REPLAY_VIDEO_TAIL_MS = 1400
/**
 * How long a replay video may be.
 *
 * The limit is memory, not taste: the muxer writes into an `ArrayBufferTarget`,
 * so the whole MP4 is held in RAM until the download starts. At 1920x1080 the
 * encoder sits on its 8 Mbps floor, which is 1 MB per second of video — five
 * minutes is ~300 MB resident, and more than that during the buffer's growth.
 *
 * Two minutes was too tight in practice. A narrated Teach lesson holds each
 * sentence long enough to read, so a twenty-two step lesson already ran 92s,
 * and any lesson worth watching was one sentence away from being unexportable.
 */
export const MAX_REPLAY_VIDEO_DURATION_MS = 300_000

// Custom variation definitions are global, executable WGSL today; they are not
// part of the portable recorder schema. Publishing a take that references one
// would therefore depend on whichever local registry happens to render it.
const CUSTOM_VARIATION_TYPE_PREFIX = 'custom_'

export type { ReplayVideoSpec }

export type ReplayVideoSchedule = {
  fps: number
  actionTimesMs: number[]
  /** One distinct output frame per authored step, even for zero-gap actions. */
  actionFrames: number[]
  /**
   * How many frames after each step's own frame are INTERMEDIATE frames of the
   * glide into it. Zero means that step is a cut, which is every step when
   * glides are off — and then this whole file behaves as it always has.
   *
   * Always at least one frame short of the step's run, so the settled state is
   * seen before the next step arrives.
   */
  glideFrames: number[]
  /** Each glide's length and tier, as the live replay plans it. */
  glideMs: number[]
  glideTiers: GlideQualityTier[]
  /** Whether the take played in the run after each step, and each step's
   *  take time: inside a play window every frame shows its own moment. */
  playing: boolean[]
  stepTakeMs: number[]
  playbackSpeed: number
  durationMs: number
  totalFrames: number
  /**
   * How long to hold after the last step — the requested tail, or the closing
   * sentence's reading time when that is longer. The interface capture records
   * the live player rather than these frames, so it has to wait this and not
   * the constant, or it cuts the closing line off mid-read.
   */
  tailMs: number
}

export type ReplayVideoFrameState = {
  flame: FlameDescriptor
  palette: Palette | undefined
  blendFlame: FlameDescriptor | undefined
  blendWeight: number
  adaptiveFilter: boolean
  stochasticFilter: boolean
  action: RecordedAction | undefined
  actionIndex: number
  /** Where in the glide into this step the frame sits. 1 = settled. */
  glideT: number
  /** The timeline frame the flame is posed at, when the take animates. */
  playhead: number | undefined
}

/** Which state an output frame shows: a step, how far into its glide, and
 *  inside a play window the take time the playhead is at. */
export type ReplayVideoStateAt = {
  actionIndex: number
  glideT: number
  takeMs?: number
}

export type ReplayVideoDriver = {
  readonly session: RecordedSession
  /**
   * State after action `index`; -1 is the recorded baseline. `glideT` below 1
   * returns the flame partway through the transition INTO that action, which
   * is a pure function of the pair — the same plan sampled twice is identical,
   * so two exports of one session produce the same frames.
   */
  advanceTo: (
    index: number,
    glideT?: number,
    takeMs?: number,
  ) => ReplayVideoFrameState
  reset: () => ReplayVideoFrameState
}

/** State identity that actually requires a fresh GPU render. Captions and
 * presentation-only commands intentionally do not participate, so the video
 * renderer can reuse the last artwork frame for those steps. */
export function replayVideoVisualFingerprint(
  state: ReplayVideoFrameState,
): string {
  return JSON.stringify({
    renderSettings: state.flame.renderSettings,
    transforms: state.flame.transforms,
    finalTransform: state.flame.finalTransform,
    palette: state.palette,
    blendFlame: state.blendFlame,
    blendWeight: state.blendWeight,
    adaptiveFilter: state.adaptiveFilter,
    stochasticFilter: state.stochasticFilter,
    // Without this, a glide whose frames differ below JSON precision would be
    // read as "nothing changed" and one bitmap would be reused for the whole
    // transition.
    glideT: state.glideT,
  })
}

type TimelineSnapshotKeyframe =
  TimelineSnapshot['tracks'][number]['keyframes'][number]
type TimelineSnapshotValue = TimelineSnapshotKeyframe['value']

type MutableTimeline = {
  snapshot: TimelineSnapshot
}

function nextSetterValue<T>(current: T, next: T | ((value: T) => T)): T {
  return typeof next === 'function' ? (next as (value: T) => T)(current) : next
}

export function replayVideoInitialTimelineSnapshot(
  session: RecordedSession,
): TimelineSnapshot {
  if (session.initialTimeline) return deepClone(session.initialTimeline)
  return {
    config: { ...defaultTimelineConfig(), timeScale: 1 },
    currentFrame: 0,
    animationEnabled: false,
    autoKeyframe: true,
    previewHeld: false,
    tracks: [],
  }
}

function initialViewSnapshot(session: RecordedSession): SessionViewSnapshot {
  return deepClone(
    session.initialView ?? {
      qualityPreset: 'high',
      pixelRatio: 1,
      adaptiveFilter: true,
      stochasticFilter: false,
      flyMode: false,
      showTimeline: false,
      sidebarOpen: true,
      paletteRestoreColors: {},
    },
  )
}

function initialAudioSnapshot(session: RecordedSession): AudioWiringSnapshot {
  return deepClone(
    session.initialAudio ?? {
      mapping: { preset: 'custom', mappings: [] },
      enabled: false,
      source: 'file',
    },
  )
}

function findKeyframe(
  timeline: MutableTimeline,
  path: string,
  frame: number,
): TimelineSnapshotKeyframe | undefined {
  return timeline.snapshot.tracks
    .find((track) => track.parameterPath === path)
    ?.keyframes.find((keyframe) => keyframe.frame === frame)
}

function setKeyframe(
  timeline: MutableTimeline,
  path: string,
  frame: number,
  value: TimelineSnapshotValue,
  easing?: string,
  interp?: string,
): void {
  const tracks = timeline.snapshot.tracks
  let track = tracks.find((candidate) => candidate.parameterPath === path)
  if (!track) {
    track = { parameterPath: path, keyframes: [] }
    tracks.push(track)
  }
  const existing = track.keyframes.find((keyframe) => keyframe.frame === frame)
  if (existing) {
    existing.value = deepClone(value)
    if (easing !== undefined) {
      existing.easing = easing as TimelineSnapshotKeyframe['easing']
    }
    if (interp !== undefined) {
      existing.interp = interp as TimelineSnapshotKeyframe['interp']
    }
  } else {
    track.keyframes.push({
      frame,
      value: deepClone(value),
      easing: easing as TimelineSnapshotKeyframe['easing'],
      interp: interp as TimelineSnapshotKeyframe['interp'],
    })
  }
}

function removeKeyframe(
  timeline: MutableTimeline,
  path: string,
  frame: number,
): void {
  timeline.snapshot.tracks = timeline.snapshot.tracks
    .map((track) =>
      track.parameterPath === path
        ? {
            ...track,
            keyframes: track.keyframes.filter(
              (keyframe) => keyframe.frame !== frame,
            ),
          }
        : track,
    )
    .filter((track) => track.keyframes.length > 0)
}

function writeTimelineValue(
  flame: FlameDescriptor,
  path: string,
  value: TimelineSnapshotValue,
): void {
  // A few first-level settings are intentionally generic in the editor and
  // are newer than applyTracksToFlame's explicit list. Preserve those too.
  if (path === 'blendWeight' && typeof value === 'number') {
    flame.renderSettings.blendWeight = value
  } else if (!path.includes('.') && path in flame.renderSettings) {
    ;(flame.renderSettings as unknown as Record<string, unknown>)[path] =
      deepClone(value)
  }

  // Reuse the renderer's canonical path application for camera, transform,
  // variation and final-transform tracks. Last, so that its schema projection
  // holds the write above to the domain the live write-through keeps.
  applyTracksToFlame(
    [
      {
        parameterPath: path,
        keyframes: [{ frame: 0, value: deepClone(value) }],
      },
    ],
    flame,
    0,
  )
}

function applyTimelinePose(
  base: FlameDescriptor,
  timeline: TimelineSnapshot,
): FlameDescriptor {
  const posed = deepClone(base)
  if (!timeline.animationEnabled || !timeline.previewHeld) return posed
  const frame = timeline.currentFrame ?? timeline.config.startFrame
  // Keep generic first-level render settings and blendWeight in sync with the
  // live editor. applyTracksToFlame owns the structured path vocabulary, and
  // runs last so its schema projection covers these writes too.
  for (const track of timeline.tracks) {
    if (track.parameterPath.includes('.')) continue
    const value = resolveLoopValue(
      track.keyframes,
      frame,
      loopOptsFromConfig(timeline.config, timeline.tracks),
    )
    if (
      value !== null &&
      (track.parameterPath === 'blendWeight' ||
        track.parameterPath in posed.renderSettings)
    ) {
      ;(posed.renderSettings as unknown as Record<string, unknown>)[
        track.parameterPath
      ] = deepClone(value)
    }
  }
  applyTracksToFlame(
    timeline.tracks,
    posed,
    frame,
    loopOptsFromConfig(timeline.config, timeline.tracks),
  )
  return posed
}

function paletteFromFlame(flame: FlameDescriptor): Palette | undefined {
  const palette = flame.renderSettings.palette
  if (!palette) return undefined
  return {
    id: palette.id,
    name: palette.name,
    entries: palette.entries.map((entry) => ({ ...entry })),
    source: 'imported',
  }
}

function flameUsesCustomVariation(flame: FlameDescriptor): boolean {
  return Object.values(flame.transforms).some((transform) =>
    Object.values(transform.variations).some((variation) =>
      variation.type.startsWith(CUSTOM_VARIATION_TYPE_PREFIX),
    ),
  )
}

export function assertReplayVideoStatePortable(
  state: ReplayVideoFrameState,
  actionIndex: number,
): void {
  if (
    flameUsesCustomVariation(state.flame) ||
    (state.blendFlame !== undefined &&
      flameUsesCustomVariation(state.blendFlame))
  ) {
    const atStep =
      actionIndex < 0 ? 'recording baseline' : `step ${actionIndex + 1}`
    throw new Error(
      `Replay video cannot yet package custom variation code used by the ${atStep}. Replace it with built-in variations before exporting this take.`,
    )
  }
}

function valueReferencesCustomVariation(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return false
  if (Array.isArray(value)) {
    return value.some(valueReferencesCustomVariation)
  }
  const record = value as Record<string, unknown>
  if (
    typeof record.type === 'string' &&
    record.type.startsWith(CUSTOM_VARIATION_TYPE_PREFIX)
  ) {
    return true
  }
  return Object.values(record).some(valueReferencesCustomVariation)
}

function actionReferencesCustomVariation(action: RecordedAction): boolean {
  if (
    action.id === 'flame.addVariation' &&
    typeof action.args[1] === 'string' &&
    action.args[1].startsWith(CUSTOM_VARIATION_TYPE_PREFIX)
  ) {
    return true
  }
  // Randomizer configs carry variation ids as strings rather than descriptor
  // objects. Current UI records their finished flame, but keep imported legacy
  // actions honest too.
  if (action.id === 'flame.randomize' || action.id === 'flame.mutate') {
    const stack = [...action.args]
    while (stack.length > 0) {
      const value = stack.pop()
      if (
        typeof value === 'string' &&
        value.startsWith(CUSTOM_VARIATION_TYPE_PREFIX)
      ) {
        return true
      }
      if (Array.isArray(value)) stack.push(...value)
      else if (value !== null && typeof value === 'object') {
        stack.push(...Object.values(value))
      }
    }
  }
  return action.args.some(valueReferencesCustomVariation)
}

function buildScheduleSpec(
  playbackSpeed: number,
  leadInMs = REPLAY_VIDEO_LEAD_IN_MS,
  tailMs = REPLAY_VIDEO_TAIL_MS,
  glide?: ReplayGlideOptions,
): ReplayVideoSpec {
  if (!Number.isFinite(playbackSpeed) || playbackSpeed <= 0) {
    throw new Error('Replay video speed must be greater than zero')
  }
  return {
    version: 1,
    playbackSpeed,
    leadInMs,
    tailMs,
    ...(glide === undefined ? {} : { glide }),
  }
}

export function createReplayVideoSchedule(
  session: RecordedSession,
  playbackSpeed = 1,
  fps = REPLAY_VIDEO_FPS,
  leadInMs = REPLAY_VIDEO_LEAD_IN_MS,
  tailMs = REPLAY_VIDEO_TAIL_MS,
  glide: ReplayGlideOptions = { enabled: false },
): ReplayVideoSchedule {
  if (!Number.isFinite(fps) || fps <= 0) {
    throw new Error('Replay video FPS must be greater than zero')
  }
  const spec = buildScheduleSpec(playbackSpeed, leadInMs, tailMs)
  // The same number the live player uses, from the same function, for the same
  // reason the gap rule is shared, at the tier the take has in force there.
  const stepGlides = glideOptionsByStep(session, glide)
  const glideMs = session.actions.map((action, index) =>
    glideMsForAction(action, stepGlides[index]!),
  )
  const playing = planPlayWindows(session.actions).after.map(
    (window) => window !== undefined,
  )
  let cursor = spec.leadInMs
  const actionTimesMs: number[] = []
  const actionFrames: number[] = []
  let previousActionFrame = -1
  for (let index = 0; index < session.actions.length; index++) {
    const action = session.actions[index]!
    const previous = index > 0 ? session.actions[index - 1] : undefined
    // The same rule the live player uses, not a copy of it: the interface
    // exporter validates this schedule and then screen-records the player, so
    // the two drifting apart overruns the capture budget.
    cursor += stepGapMs(
      previous,
      action,
      spec.playbackSpeed,
      index > 0 ? glideMs[index - 1]! : 0,
      index > 0 && playing[index - 1]!,
    )
    // Two companion commands can share a timestamp. A video cannot represent
    // both on one frame, so advance at least one frame and never silently skip
    // an authored step/caption.
    const frame = Math.max(
      previousActionFrame + 1,
      Math.ceil((cursor * fps) / 1000),
    )
    previousActionFrame = frame
    actionFrames.push(frame)
    actionTimesMs.push((frame * 1000) / fps)
  }
  const finalActionTime = actionTimesMs.at(-1) ?? spec.leadInMs
  // A closing sentence has no step after it to be the dwell on, so it would
  // otherwise get the bare tail — on the one line the lesson was building to.
  // The same hold the live player gives its last step, so the two agree for
  // an authored `holdMs` as well as for a closing sentence — and so the
  // interface capture, which waits the remainder, always adds up to exactly
  // this.
  const effectiveTailMs = Math.max(
    spec.tailMs,
    closingHoldMs(session.actions.at(-1), spec.playbackSpeed) ?? 0,
  )
  const durationMs = Math.max(cursor, finalActionTime) + effectiveTailMs
  if (durationMs > MAX_REPLAY_VIDEO_DURATION_MS) {
    throw new Error(
      `Replay video is ${Math.ceil(durationMs / 1000)}s; the current limit is ${MAX_REPLAY_VIDEO_DURATION_MS / 1000}s. Choose a faster replay speed, shorten authored holds, or split the take — steps are paced to be watchable, so a long take runs longer than it was recorded.`,
    )
  }
  const totalFrames = Math.max(
    1,
    (actionFrames.at(-1) ?? -1) + 1,
    Math.ceil((durationMs * fps) / 1000),
  )
  // Second pass, because a step's glide can never be longer than the run it
  // lives in: the settled state has to be on screen before the next step, or
  // the viewer never sees where the transition arrived.
  const glideFrames = actionFrames.map((frame, index) => {
    const runEnd = actionFrames[index + 1] ?? totalFrames
    const run = Math.max(1, runEnd - frame)
    const wanted = Math.round((glideMs[index]! * fps) / 1000)
    return Math.max(0, Math.min(wanted, run - 1))
  })
  return {
    fps,
    actionTimesMs,
    actionFrames,
    glideFrames,
    glideMs,
    glideTiers: stepGlides.map((options) => options.tier),
    playing,
    stepTakeMs: session.actions.map((action) => action.t),
    playbackSpeed: spec.playbackSpeed,
    durationMs,
    tailMs: effectiveTailMs,
    // Keep the final authored action representable even when a future caller
    // deliberately asks for no tail. Frame indexes are zero-based, so an
    // action landing on frame N needs at least N + 1 output frames.
    totalFrames,
  }
}

/**
 * Which step an output frame belongs to, and how far into its glide it sits.
 *
 * `glideT` walks `1/(n+1) … n/(n+1)` across the n intermediate frames and is
 * exactly 1 from the settled frame onwards, so the transition is seen arriving
 * rather than starting already arrived.
 */
export function replayStateAtFrame(
  schedule: ReplayVideoSchedule,
  frameIndex: number,
): ReplayVideoStateAt {
  let actionIndex = -1
  for (let index = 0; index < schedule.actionFrames.length; index++) {
    if (schedule.actionFrames[index]! > frameIndex) break
    actionIndex = index
  }
  if (actionIndex < 0) return { actionIndex, glideT: 1 }
  const count = schedule.glideFrames[actionIndex] ?? 0
  const offset = frameIndex - schedule.actionFrames[actionIndex]!
  const glideT = count <= 0 || offset >= count ? 1 : (offset + 1) / (count + 1)
  if (!schedule.playing[actionIndex]) return { actionIndex, glideT }
  // Inside a play window: the take time it shows, never past the next step.
  const ran = ((offset * 1000) / schedule.fps) * schedule.playbackSpeed
  const until = schedule.stepTakeMs[actionIndex + 1] ?? Number.POSITIVE_INFINITY
  const takeMs = Math.min(until, schedule.stepTakeMs[actionIndex]! + ran)
  return { actionIndex, glideT, takeMs }
}

/** One output frame's quality: a glide frame at its step's tier, else full. */
export function replayFrameQuality(
  schedule: ReplayVideoSchedule,
  at: ReplayVideoStateAt,
  quality: number,
): number {
  const tier = resolveGlideQuality(schedule.glideTiers[at.actionIndex])
  return glideFrameQuality(quality, tier, at.glideT)
}

export function replayActionIndexAtFrame(
  schedule: ReplayVideoSchedule,
  frameIndex: number,
): number {
  return replayStateAtFrame(schedule, frameIndex).actionIndex
}

/**
 * Number of consecutive frames sharing the same semantic replay state.
 *
 * A glide frame is its own state — that is the whole point of one — so a run
 * inside a transition is a single frame and each is rendered to convergence.
 */
export function replayFramesInStateRun(
  schedule: ReplayVideoSchedule,
  frameIndex: number,
): number {
  const here = replayStateAtFrame(schedule, frameIndex)
  let count = 1
  while (frameIndex + count < schedule.totalFrames) {
    const next = replayStateAtFrame(schedule, frameIndex + count)
    if (
      next.actionIndex !== here.actionIndex ||
      next.glideT !== here.glideT ||
      next.takeMs !== here.takeMs
    ) {
      break
    }
    count++
  }
  return count
}

export function createReplayVideoDriver(
  inputSession: RecordedSession,
  glides?: Pick<ReplayVideoSchedule, 'glideMs' | 'glideTiers'>,
): ReplayVideoDriver {
  const validatedSession = validateSession(deepClone(inputSession))
  if (!validatedSession) {
    throw new Error('The recording is not a valid replay session')
  }
  const session: RecordedSession = validatedSession
  for (let index = 0; index < session.actions.length; index++) {
    const action = session.actions[index]!
    const reason = preflightReplayCommand(action.id, action.args)
    if (reason !== undefined) {
      throw new Error(`Step ${index + 1}: ${reason}`)
    }
  }

  let flame = deepClone(session.initial)
  const timeline: MutableTimeline = {
    snapshot: replayVideoInitialTimelineSnapshot(session),
  }
  let view = initialViewSnapshot(session)
  let audio = initialAudioSnapshot(session)
  let sonification: SonificationSnapshot | undefined =
    session.initialSonification === undefined
      ? undefined
      : deepClone(session.initialSonification)
  let paletteRestoreColors: TransformColorSnapshot = deepClone(
    view.paletteRestoreColors ?? {},
  )
  let sidebarOpen = view.sidebarOpen
  let lastApplied = -1
  /** The flame each step glides out of, and the plan that does the gliding. */
  const glideSources = new Map<number, FlameDescriptor>()
  const glidePlans = new Map<number, GlidePlan | undefined>()
  /** The take's play windows, paced as the in-app replay paces them. */
  const pacer = createPlayheadPacer(session.actions)
  /** The take time the playhead was last paced to: it only walks forward. */
  let pacedTo = Number.NEGATIVE_INFINITY

  /** Put the playhead where the take had it at take time `t`. */
  function pacePlayhead(t: number): void {
    pacedTo = t
    const frame = pacer.frameAt(t, timeline.snapshot.config)
    if (frame === undefined) return
    timeline.snapshot.currentFrame = frame
    timeline.snapshot.previewHeld = true
  }

  const setFlameDescriptor: HistorySetter<FlameDescriptor> = (mutate) => {
    const draft = deepClone(flame)
    const replacement = mutate(draft)
    flame = deepClone(replacement ?? draft)
  }

  /**
   * The Auto exposure target the editor's camera hook last saw. The take holds
   * no step for what the rule writes: the editor writes it around the steps,
   * once the camera's distance or a setting of the rule moves the target, so
   * the video follows it at the same moments (hooks/useWorkspaceCamera.ts).
   * The document's distance, never the timeline's pose: the editor keeps the
   * exposure while its timeline moves the camera.
   */
  let exposureTarget: number | undefined

  function followAutoExposure(): void {
    const target = autoExposure3D(flame.renderSettings)
    if (target === exposureTarget) return
    exposureTarget = target
    const exposure = followAutoExposure3D(target, flame.renderSettings.exposure)
    if (exposure === undefined) return
    setFlameDescriptor((draft) => {
      draft.renderSettings.exposure = exposure
    })
  }
  followAutoExposure()

  const context: CommandContext = {
    flameDescriptor: () => flame,
    setFlameDescriptor,
    paletteRestoreColors: () => paletteRestoreColors,
    blendFlame: () =>
      tryValidateFlame(deepClone(flame.renderSettings.blendFlame)),
    setBlendFlame: (next) => {
      setFlameDescriptor((draft) => {
        if (next === undefined) delete draft.renderSettings.blendFlame
        else draft.renderSettings.blendFlame = deepClone(next)
      })
    },
    blendWeight: () => flame.renderSettings.blendWeight ?? 0,
    setBlendWeight: (next) => {
      setFlameDescriptor((draft) => {
        draft.renderSettings.blendWeight = next
      })
    },
    pixelRatio: () => view.pixelRatio ?? 1,
    setPixelRatio: (next) => {
      const value = nextSetterValue(view.pixelRatio ?? 1, next)
      view.pixelRatio = value as 1 | 0.5 | 0.25
      return value
    },
    zoom: () => flame.renderSettings.camera.zoom,
    setZoom: (next) => {
      const value = nextSetterValue(flame.renderSettings.camera.zoom, next)
      setFlameDescriptor((draft) => {
        draft.renderSettings.camera.zoom = value
      })
      return value
    },
    position: () => vec2f(...flame.renderSettings.camera.position),
    setPosition: (next) => {
      const current = vec2f(...flame.renderSettings.camera.position)
      const value = nextSetterValue(current, next)
      setFlameDescriptor((draft) => {
        draft.renderSettings.camera.position = [value[0], value[1]]
      })
      return value
    },
    sidebar: {
      open: () => sidebarOpen,
      setOpen: (next) => {
        sidebarOpen = nextSetterValue(sidebarOpen, next)
        return sidebarOpen
      },
    },
    timeline: {
      tracks: () => timeline.snapshot.tracks,
      setTracks: (next) => {
        timeline.snapshot.tracks = deepClone(
          nextSetterValue(timeline.snapshot.tracks, next),
        )
        return timeline.snapshot.tracks
      },
      animationEnabled: () => timeline.snapshot.animationEnabled ?? false,
      setAnimationEnabled: (next) => {
        const value = nextSetterValue(
          timeline.snapshot.animationEnabled ?? false,
          next,
        )
        timeline.snapshot.animationEnabled = value
        return value
      },
      duration: () => timeline.snapshot.config.endFrame,
      setDuration: (duration) => {
        timeline.snapshot.config.endFrame = duration
      },
      currentFrame: () =>
        timeline.snapshot.currentFrame ?? timeline.snapshot.config.startFrame,
      setCurrentFrame: (next) => {
        const current =
          timeline.snapshot.currentFrame ?? timeline.snapshot.config.startFrame
        const value = Math.max(
          timeline.snapshot.config.startFrame,
          Math.min(
            timeline.snapshot.config.endFrame,
            nextSetterValue(current, next),
          ),
        )
        timeline.snapshot.currentFrame = value
        timeline.snapshot.previewHeld = true
        return value
      },
      setPreviewHeld: (next) => {
        const value = nextSetterValue(
          timeline.snapshot.previewHeld ?? false,
          next,
        )
        timeline.snapshot.previewHeld = value
        return value
      },
      play: () => {},
      setLoop: (loop) => {
        timeline.snapshot.config.loop = loop
      },
      setFps: (fps) => {
        timeline.snapshot.config.fps = fps
      },
      setAutoFps: (enabled) => {
        timeline.snapshot.config.autoFps = enabled
      },
      setTimeScale: (scale) => {
        timeline.snapshot.config.timeScale = scale
      },
      addKeyframe: (path, frame, value, easing, interp) => {
        setKeyframe(timeline, path, frame, value, easing, interp)
        if (frame === timeline.snapshot.currentFrame) {
          writeTimelineValue(flame, path, value)
        }
      },
      edit: {
        removeKeyframe: (path, frame) => {
          removeKeyframe(timeline, path, frame)
        },
        setKeyframeValue: (path, frame, value, easing, interp) => {
          setKeyframe(timeline, path, frame, value, easing, interp)
          if (frame === timeline.snapshot.currentFrame) {
            writeTimelineValue(flame, path, value)
          }
        },
        setKeyframeInterp: (path, frame, interp) => {
          const keyframe = findKeyframe(timeline, path, frame)
          if (keyframe) {
            keyframe.interp = interp as TimelineSnapshotKeyframe['interp']
          }
        },
        moveKeyframe: (path, from, to) => {
          const keyframe = findKeyframe(timeline, path, from)
          if (!keyframe) return
          removeKeyframe(timeline, path, from)
          setKeyframe(
            timeline,
            path,
            to,
            keyframe.value,
            keyframe.easing,
            keyframe.interp,
          )
        },
        relocateKeyframe: (path, from, to) => {
          if (findKeyframe(timeline, path, to)) return
          const keyframe = findKeyframe(timeline, path, from)
          if (!keyframe) return
          removeKeyframe(timeline, path, from)
          setKeyframe(
            timeline,
            path,
            to,
            keyframe.value,
            keyframe.easing,
            keyframe.interp,
          )
        },
        addKeyframeValuesAtFrame: (writes, frame) => {
          for (const [path, value] of writes) {
            setKeyframe(timeline, path, frame, value)
            if (frame === timeline.snapshot.currentFrame) {
              writeTimelineValue(flame, path, value)
            }
          }
        },
        removeTrack: (path) => {
          timeline.snapshot.tracks = timeline.snapshot.tracks.filter(
            (track) => track.parameterPath !== path,
          )
        },
        clearTracks: () => {
          timeline.snapshot.tracks = []
          timeline.snapshot.previewHeld = false
        },
        setLoopMode: (mode) => {
          const config = timeline.snapshot.config
          config.loopMode = mode
          if (mode !== 'off') config.loop = true
          if (mode === 'seamless') {
            const userEnd = getUserEndFrame(
              timeline.snapshot.tracks,
              config.startFrame,
            )
            const span = Math.max(1, userEnd - config.startFrame)
            if (config.endFrame <= userEnd) config.endFrame = userEnd + span
          }
        },
        setAutoKeyframe: (enabled) => {
          timeline.snapshot.autoKeyframe = enabled
        },
        snapshot: () => deepClone(timeline.snapshot),
        load: (snapshot) => {
          timeline.snapshot = deepClone(snapshot)
        },
      },
    },
    audio: {
      snapshot: () => deepClone(audio),
      canEnable: () => false,
      setMapping: (mapping) => {
        audio.mapping = deepClone(mapping)
      },
      setEnabled: (enabled) => {
        // Session files carry no resource bytes. Keep the data state but never
        // attach an unrelated runtime resource to a deterministic export.
        audio.enabled = enabled
      },
      setSource: (source) => {
        audio.source = source
      },
    },
    sonification: {
      snapshot: () =>
        deepClone(
          sonification ?? {
            version: 1,
            enabled: false,
            config: {
              model: 'orchestral',
              volume: 0.5,
              updateRate: 30,
              scale: 'pentatonicMajor',
              voiceCount: 6,
              harmonicDensity: 1,
              triggerRate: 4,
              spatialSpread: 0.5,
              reverbMix: 0.25,
            },
          },
        ),
      setConfig: (config) => {
        sonification = {
          version: 1,
          enabled: sonification?.enabled ?? false,
          config: deepClone(config),
        }
      },
      setEnabled: (enabled) => {
        if (sonification) sonification.enabled = enabled
      },
    },
    view: {
      setQualityPreset: (key) => {
        if (key in qualityPresets) view.qualityPreset = key
      },
      setAdaptiveFilter: (enabled) => {
        view.adaptiveFilter = enabled
      },
      setStochasticFilter: (enabled) => {
        view.stochasticFilter = enabled
      },
      setFlyMode: (enabled) => {
        // The editor's 3D camera levels the roll as fly mode ends, through the
        // same command, and it is mounted only while the flame is 3D.
        const roll =
          flame.renderSettings.dimensions === 3
            ? rollAfterFlyModeChange(view.flyMode, enabled)
            : undefined
        view.flyMode = enabled
        if (roll !== undefined) {
          executeReplayCommand(
            'flame.setRenderSetting',
            context,
            'camera3D.roll',
            roll,
          )
        }
      },
      setShowTimeline: (shown) => {
        view.showTimeline = shown
      },
    },
    camera: {
      center: () => {
        setFlameDescriptor((draft) => {
          draft.renderSettings.camera.position = [0, 0]
          draft.renderSettings.camera.zoom = 1
        })
      },
    },
    modal: { open: () => {} },
    // This world's glides come from the export request and its own plans: a
    // take's Glide steps change nothing here, and never the viewer's.
    ...APART_FROM_LIVE_GLIDE,
  }

  function frameState(
    index: number,
    override?: { flame: FlameDescriptor; glideT: number },
  ): ReplayVideoFrameState {
    const posed = override?.flame ?? applyTimelinePose(flame, timeline.snapshot)
    const blendDescriptor = posed.renderSettings.blendFlame
    const blendFlame =
      blendDescriptor === undefined
        ? undefined
        : tryValidateFlame(deepClone(blendDescriptor))
    return {
      flame: posed,
      // Derived from the flame being shown, not from the settled one: during a
      // glide the palette is whatever the intermediate carries, which in v1 is
      // the old one until the settle (see `plan.notes`).
      palette: paletteFromFlame(posed),
      blendFlame,
      blendWeight: posed.renderSettings.blendWeight ?? 0,
      adaptiveFilter: view.adaptiveFilter,
      stochasticFilter: view.stochasticFilter,
      action: index < 0 ? undefined : session.actions[index],
      actionIndex: index,
      glideT: override?.glideT ?? 1,
      playhead:
        timeline.snapshot.animationEnabled && timeline.snapshot.previewHeld
          ? (timeline.snapshot.currentFrame ??
            timeline.snapshot.config.startFrame)
          : undefined,
    }
  }

  function reset(): ReplayVideoFrameState {
    flame = deepClone(session.initial)
    timeline.snapshot = replayVideoInitialTimelineSnapshot(session)
    view = initialViewSnapshot(session)
    audio = initialAudioSnapshot(session)
    sonification =
      session.initialSonification === undefined
        ? undefined
        : deepClone(session.initialSonification)
    paletteRestoreColors = deepClone(view.paletteRestoreColors ?? {})
    sidebarOpen = view.sidebarOpen
    exposureTarget = undefined
    followAutoExposure()
    lastApplied = -1
    glideSources.clear()
    glidePlans.clear()
    pacer.reset()
    pacedTo = Number.NEGATIVE_INFINITY
    return frameState(-1)
  }

  function advanceTo(
    index: number,
    glideT = 1,
    takeMs?: number,
  ): ReplayVideoFrameState {
    const target = Math.min(
      session.actions.length - 1,
      Math.max(-1, Math.floor(index)),
    )
    // The playhead walks the take forward, so an earlier moment of the same
    // step is replayed from the baseline like an earlier step is.
    if (
      target < lastApplied ||
      (target === lastApplied && takeMs !== undefined && takeMs < pacedTo)
    ) {
      reset()
    }
    for (
      let actionIndex = lastApplied + 1;
      actionIndex <= target;
      actionIndex++
    ) {
      const action = session.actions[actionIndex]!
      // The playhead where the take had it when this step ran.
      pacePlayhead(action.t)
      // The state this step glides OUT of, kept before the command replaces
      // it. Posed, so a timeline the session carries is included at both ends.
      const before = applyTimelinePose(flame, timeline.snapshot)
      const nextPaletteRestoreColors = paletteRestoreColorsAfterReplayCommand(
        action.id,
        action.args,
        flame,
        paletteRestoreColors,
      )
      if (
        !executeReplayCommand(action.id, context, ...deepClone(action.args))
      ) {
        throw new Error(`Step ${actionIndex + 1} could not be replayed`)
      }
      followAutoExposure()
      paletteRestoreColors = deepClone(nextPaletteRestoreColors)
      glideSources.set(actionIndex, before)
      lastApplied = actionIndex
      const { config } = timeline.snapshot
      pacer.afterStep(
        actionIndex,
        timeline.snapshot.currentFrame ?? config.startFrame,
        config,
      )
    }
    if (takeMs !== undefined) pacePlayhead(takeMs)
    const settled = frameState(target)
    if (glideT >= 1 || target < 0) return settled
    const plan = glidePlanFor(target, settled.flame)
    if (plan === undefined) return settled
    const sampled = sampleGlide(plan, glideT)
    return frameState(target, {
      // Inside a window the glide is posed at the moving frame, as live.
      flame: pacer.current()
        ? applyTimelinePose(sampled, timeline.snapshot)
        : sampled,
      glideT,
    })
  }

  /**
   * The plan for the transition into `index`, made once and reused.
   *
   * Planning is the expensive half and the sample is the cheap one, so a
   * twenty-frame glide plans once and samples twenty times — which is also
   * what makes two exports of the same session frame-for-frame identical.
   */
  function glidePlanFor(
    index: number,
    settledFlame: FlameDescriptor,
  ): GlidePlan | undefined {
    if (glidePlans.has(index)) return glidePlans.get(index)
    const from = glideSources.get(index)
    // Planned as the live runtime plans the step (runtime.ts `start`).
    const planned =
      from &&
      planGlide(from, settledFlame, {
        durationMs: glides?.glideMs[index],
        quality: glides?.glideTiers[index],
      })
    const usable =
      planned === undefined || isGlideRefusal(planned) ? undefined : planned
    glidePlans.set(index, usable)
    return usable
  }

  return { session, advanceTo, reset }
}

export function createReplayVideoSpec(
  playbackSpeed = 1,
  glide?: ReplayGlideOptions,
): ReplayVideoSpec {
  return buildScheduleSpec(
    playbackSpeed,
    REPLAY_VIDEO_LEAD_IN_MS,
    REPLAY_VIDEO_TAIL_MS,
    glide,
  )
}

/** Build a detached, background-export job from the edited replay session. */
export function createReplayVideoJobSpec(
  inputSession: RecordedSession,
  playbackSpeed = 1,
  glide?: ReplayGlideOptions,
): AnimationJobSpec {
  const session = validateSession(deepClone(inputSession))
  if (!session) throw new Error('The recording is not a valid replay session')
  // A take with uncaptured steps exports the way it replays: they were never
  // in `actions`, so there is nothing to apply for them, and the embedded
  // session keeps their count and names. The replay panel lists them before
  // an export starts (see recorder/uncapturedSteps.ts).
  if (session.actions.length === 0) {
    throw new Error('This take has no authored steps to publish as video.')
  }
  if (valueReferencesCustomVariation(session.initial)) {
    throw new Error(
      'Replay video cannot yet package custom variation code used by the recording baseline. Replace it with built-in variations before exporting this take.',
    )
  }
  const customVariationStep = session.actions.findIndex(
    actionReferencesCustomVariation,
  )
  if (customVariationStep >= 0) {
    throw new Error(
      `Replay video cannot yet package custom variation code used by the step ${customVariationStep + 1}. Replace it with built-in variations before exporting this take.`,
    )
  }
  const schedule = createReplayVideoSchedule(
    session,
    playbackSpeed,
    REPLAY_VIDEO_FPS,
    REPLAY_VIDEO_LEAD_IN_MS,
    REPLAY_VIDEO_TAIL_MS,
    glide,
  )
  const replayVideo = createReplayVideoSpec(playbackSpeed, glide)
  const driver = createReplayVideoDriver(session)
  const initial = driver.reset()
  assertReplayVideoStatePortable(initial, -1)
  const timeline = replayVideoInitialTimelineSnapshot(session)
  return {
    name: replayVideoFileName(session),
    flame: deepClone(session.initial),
    quality: 0.9,
    dimensions: { ...REPLAY_VIDEO_DIMENSIONS },
    fps: schedule.fps,
    frameStart: 0,
    frameEnd: schedule.totalFrames - 1,
    playCount: 1,
    codec: 'avc',
    embedMetadata: true,
    palette: initial.palette,
    blendFlame: initial.blendFlame,
    blendWeight: initial.blendWeight,
    tracks: deepClone(timeline.tracks),
    config: deepClone(timeline.config),
    session: deepClone(session),
    replayVideo,
  }
}

export type ReplayVideoOverlayFrame = {
  action: RecordedAction | undefined
  actionIndex: number
  totalActions: number
  progress: number
  flameName?: string
}

/**
 * The tallest the caption block may grow, in lines.
 *
 * Two lines hold about 170 characters at 1080p, and an agent's sentences
 * measured 213-266 — so every one of them was cut, the longest losing a third
 * of itself to an ellipsis. Four lines at the reduced size below hold roughly
 * 450, which covers anything the brief now asks for.
 */
const MAX_CAPTION_LINES = 4

/**
 * How much the caption shrinks once it needs more than two lines.
 *
 * Without this a four-line block at full size is 194px of a 1080px frame,
 * covering the flame the caption is describing. Shrinking as it grows keeps
 * the block around 150px, and a short caption still gets the full size.
 */
const CAPTION_FONT_STEPS = [1, 0.88, 0.78] as const

function fitCaptionLines(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current === '' ? word : `${current} ${word}`
    if (context.measureText(candidate).width <= maxWidth) {
      current = candidate
      continue
    }
    if (current !== '') lines.push(current)
    current = word
    // `maxLines`, not `maxLines - 1`: breaking one line early left the final
    // line holding only the word that overflowed the previous one, so a
    // four-line budget bought three filled lines and an orphan. With two lines
    // that cost half the caption; it is why raising the budget alone did not
    // fix the truncation.
    if (lines.length === maxLines) break
  }
  if (current !== '' && lines.length < maxLines) lines.push(current)
  const fitWithEllipsis = (line: string): string => {
    if (context.measureText(line).width <= maxWidth) return line
    const characters = Array.from(line)
    let low = 0
    let high = characters.length
    while (low < high) {
      const middle = Math.ceil((low + high) / 2)
      if (
        context.measureText(`${characters.slice(0, middle).join('')}…`).width <=
        maxWidth
      ) {
        low = middle
      } else {
        high = middle - 1
      }
    }
    return `${characters.slice(0, low).join('').trimEnd()}…`
  }

  for (let index = 0; index < lines.length; index++) {
    lines[index] = fitWithEllipsis(lines[index]!)
  }
  const consumed = lines.join(' ').split(/\s+/).filter(Boolean).length
  if (consumed < words.length && lines.length > 0) {
    const last = lines.at(-1)?.replace(/…$/, '') ?? ''
    lines[lines.length - 1] = fitWithEllipsis(`${last}…`)
  }
  return lines
}

/** Burn the replay identity, caption and progress into one publishable frame. */
export function drawReplayVideoOverlay(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  frame: ReplayVideoOverlayFrame,
): void {
  const unit = Math.min(width, height)
  const margin = unit * 0.047
  const tagFont = Math.max(13, Math.round(unit * 0.018))
  const captionFont = Math.max(22, Math.round(unit * 0.038))
  const detailFont = Math.max(12, Math.round(unit * 0.016))
  const caption =
    frame.action?.note ??
    frame.action?.label ??
    frame.action?.id ??
    frame.flameName ??
    'Starting flame'

  context.save()
  context.textBaseline = 'top'
  context.shadowColor = 'rgba(0, 0, 0, 0.72)'
  context.shadowBlur = unit * 0.012

  context.font = `700 ${tagFont}px ui-sans-serif, system-ui, sans-serif`
  // Match the orange identity used by Benchmark Lab share cards so exported
  // replays read as part of the same Lumen Apeiron publishing system.
  context.fillStyle = 'rgba(255, 116, 72, 0.98)'
  context.fillText('LUMEN APEIRON', margin, margin)
  context.font = `600 ${detailFont}px ui-sans-serif, system-ui, sans-serif`
  context.fillStyle = 'rgba(217, 231, 255, 0.78)'
  context.fillText('CREATION REPLAY', margin, margin + tagFont * 1.45)

  const textWidth = width - margin * 2
  // Take the largest size that shows the WHOLE sentence, rather than always
  // taking the largest size and cutting the sentence to fit it.
  let captionScale = 1
  let lines: string[] = []
  const captionWords = caption.trim().split(/\s+/).filter(Boolean).length
  for (const scale of CAPTION_FONT_STEPS) {
    captionScale = scale
    context.font = `650 ${Math.round(captionFont * scale)}px ui-sans-serif, system-ui, sans-serif`
    lines = fitCaptionLines(context, caption, textWidth, MAX_CAPTION_LINES)
    // Count the words that survived rather than sniffing for a trailing '…':
    // an author may end a sentence with one, and that must not be read as a
    // cut and shrink the caption for text that already fitted.
    const shown = lines.join(' ').split(/\s+/).filter(Boolean).length
    if (shown >= captionWords) break
  }
  const fittedFont = Math.round(captionFont * captionScale)
  context.font = `650 ${fittedFont}px ui-sans-serif, system-ui, sans-serif`
  const lineHeight = fittedFont * 1.18
  const blockHeight = Math.max(1, lines.length) * lineHeight
  const captionY = height - margin - blockHeight - unit * 0.045
  const gradient = context.createLinearGradient(
    0,
    captionY - unit * 0.08,
    0,
    height,
  )
  gradient.addColorStop(0, 'rgba(3, 7, 14, 0)')
  gradient.addColorStop(0.42, 'rgba(3, 7, 14, 0.58)')
  gradient.addColorStop(1, 'rgba(3, 7, 14, 0.9)')
  context.shadowBlur = 0
  context.fillStyle = gradient
  context.fillRect(
    0,
    captionY - unit * 0.08,
    width,
    height - captionY + unit * 0.08,
  )

  context.shadowColor = 'rgba(0, 0, 0, 0.8)'
  context.shadowBlur = unit * 0.012
  context.font = `650 ${fittedFont}px ui-sans-serif, system-ui, sans-serif`
  context.fillStyle = 'rgba(255, 255, 255, 0.98)'
  lines.forEach((line, index) => {
    context.fillText(line, margin, captionY + index * lineHeight)
  })

  const step = Math.max(0, frame.actionIndex + 1)
  context.font = `600 ${detailFont}px ui-monospace, SFMono-Regular, monospace`
  context.fillStyle = 'rgba(217, 231, 255, 0.78)'
  context.textAlign = 'right'
  context.fillText(
    `${String(step).padStart(2, '0')} / ${String(frame.totalActions).padStart(2, '0')}`,
    width - margin,
    height - margin - detailFont,
  )

  const progressY = height - unit * 0.012
  context.shadowBlur = 0
  context.fillStyle = 'rgba(255, 255, 255, 0.18)'
  context.fillRect(0, progressY, width, unit * 0.012)
  context.fillStyle = 'rgba(255, 116, 72, 0.96)'
  context.fillRect(
    0,
    progressY,
    width * Math.min(1, Math.max(0, frame.progress)),
    unit * 0.012,
  )
  context.restore()
}

export function replayVideoFileName(
  session: RecordedSession,
  mode: 'artwork' | 'interface' = 'artwork',
): string {
  const raw = session.initial.metadata?.name?.trim() || 'flame'
  const safe = raw.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')
  return `${safe || 'flame'}-${mode === 'interface' ? 'interface' : 'creation'}-replay`
}
