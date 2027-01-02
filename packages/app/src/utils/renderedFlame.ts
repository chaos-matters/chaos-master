// What the canvas draws: the flame the editing surfaces see, with this frame
// of audio modulation laid over it, or the frame a main-canvas export draws,
// and the limit that holds the light of what it draws while the music moves it.
import { createMemo } from 'solid-js'
import { comfortPreset } from '@/comfort/comfortPreference'
import { createLiveFrameBrightness } from '@/comfort/frameBrightnessControl'
import { animationExportRunning, exportFrame, exportFrameBrightness, exportQuality, } from '@/flame/renderStats'
import { applyAudioTargetValues } from './audioTargets'
import { deepClone } from './clone'
import type { Accessor } from 'solid-js'
import type { AudioTargetValue } from './audioMapping'
import type { FrameBrightnessControl } from '@/comfort/frameBrightnessControl'
import type { MusicFrame } from '@/flame/musicFrame'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { HardwareTier } from '@/utils/hardwareTier'

/** The flame the canvas draws, and what the canvas that draws it needs to know of the music. */
export type RenderedFlame = Accessor<FlameDescriptor> & {
  /** Makes the brightness limit of one canvas that draws the flame. Each has its own frames to hold: under a duel's half, the workspace's canvas still draws. */
  frameBrightness: () => FrameBrightnessControl
  /** What the live music makes of the flame's own zoom, as a factor on it: 1 without a zoom row, and while a main-canvas export runs. */
  zoomFactor: Accessor<number>
  /** The frame of music in the flame while it runs, another one for each. Given where a canvas that can't keep up may draw it smaller (flame/musicPicture.ts). */
  musicFrame: () => Accessor<MusicFrame | undefined> | undefined
  /** Whether the overlay moves: a paused track holds it still. Until told, it moves. And the tier of the device it moves on. */
  followRunning(
    running: Accessor<boolean>,
    tier?: Accessor<HardwareTier | null | undefined>,
  ): void
}

const OFF: FrameBrightnessControl = { draw: () => 'off' }

/**
 * Whether a device of this tier may draw a smaller picture to the music, if it
 * can't keep up. The tier is what the app measured at the first start, or what
 * was picked in Settings: High and Ultra draw a full picture in time, or were
 * picked for it. Without a tier the canvas's own pace decides alone.
 */
const mayDrawSmaller = (tier: HardwareTier | null | undefined) =>
  tier !== 'high' && tier !== 'ultra'

/**
 * Given only to the renderers, never to the editing surfaces, and that split
 * is the whole point. Modulation changes something 30 times a second; handing
 * that to the inspector would mean its memos re-run on every frame (they track
 * the effective flame as a whole, not the store paths they read) and its
 * sliders would show numbers that are not in the document — the same confusion
 * the document writes created, minus the data loss.
 *
 * `deepClone` reads the whole store, so an edit made while the music plays
 * re-runs this and the next frame is modulated from the edited flame. That
 * is the intent: edits during playback are ordinary edits, and the audio
 * goes on to drive the new flame. The frame limit is told so: each new frame
 * of music comes as a new array, so a re-run with the same one is the flame
 * under it changing, and that frame shows at once.
 *
 * With nothing modulating this is `flame` itself — the store proxy, when
 * nothing is hovered either — so the renderer keeps its fine-grained tracking
 * and nobody pays for a clone. While a main-canvas export runs it is the
 * export's frame (`exportFrame`), which carries the keyframes and the audio of
 * its own time already, and the export's own control steps the limit
 * (`exportFrameBrightness`).
 */
export function createRenderedFlame(
  flame: Accessor<FlameDescriptor>,
  modulation: Accessor<AudioTargetValue[] | undefined>,
): RenderedFlame {
  let running: Accessor<boolean> = () => true
  let tier: Accessor<HardwareTier | null | undefined> = () => undefined
  let authored = 0
  let lastValues: AudioTargetValue[] | undefined
  const live = createMemo(() => {
    const base = flame()
    if (animationExportRunning()) return base
    const values = modulation()
    if (values === undefined || values.length === 0) return base
    if (values === lastValues) authored++
    lastValues = values
    try {
      const clone: FlameDescriptor = deepClone(base)
      applyAudioTargetValues(clone, values)
      return clone
    } catch {
      return base
    }
  })
  const rendered = () => exportFrame() ?? live()
  const musicFrame = () => (running() ? lastValues : undefined)
  const frameBrightness = () =>
    createLiveFrameBrightness({
      overlay: () => (modulation()?.length ?? 0) > 0,
      running: () => running(),
      authored: () => authored,
      preset: comfortPreset,
      capturing: () => exportQuality() !== undefined,
      exporting: () =>
        animationExportRunning() ? (exportFrameBrightness() ?? OFF) : undefined,
    })
  return Object.assign(rendered, {
    frameBrightness,
    zoomFactor: () => {
      const factor =
        live().renderSettings.camera.zoom / flame().renderSettings.camera.zoom
      return Number.isFinite(factor) && factor > 0 ? factor : 1
    },
    musicFrame: () => (mayDrawSmaller(tier()) ? musicFrame : undefined),
    followRunning: (
      nextRunning: Accessor<boolean>,
      nextTier: typeof tier = tier,
    ) => {
      running = nextRunning
      tier = nextTier
    },
  })
}

/**
 * A camera value the workspace's canvas shows: the one in the frame a
 * main-canvas export draws, while one does, and `live` otherwise. Gestures
 * keep writing the document's camera. Where the user may steer, the frame
 * takes it from there at once.
 */
export function cameraShown<T>(
  live: Accessor<T>,
  inFrame: (settings: FlameDescriptor['renderSettings']) => T,
): Accessor<T> {
  return () => {
    const frame = exportFrame()
    return frame ? inFrame(frame.renderSettings) : live()
  }
}
