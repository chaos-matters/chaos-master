import { createSignal } from 'solid-js'
import { isSessionRecording } from '@/recorder/recorder'
import { persistentSignal } from '@/utils/persistentSignal'
import type { Accessor } from 'solid-js'

/**
 * Chrome state for the recorder dock — where it sits, how visible it is, and
 * whether its panels are expanded.
 *
 * Module-level (and persisted) rather than owned by MainWorkspace because the
 * FloatingActions toolbar toggles visibility from the other side of the tree,
 * and because a dock the user has parked somewhere should still be there after
 * a reload. Same shape as the rest of the app's UI preferences.
 */

/** Viewport position of a dragged dock's bar. */
export type RecorderOffset = { x: number; y: number }

export type RecorderPlace = [
  Accessor<RecorderOffset | null>,
  (offset: RecorderOffset | null) => void,
]

/** Caption persistence is transient UI state, never a saved preference. It is
 * shared because both the dock and the floating toolbar can hide the panel. */
export const [recorderSavePending, setRecorderSavePending] = createSignal(false)

/** A full-interface replay export records the mounted editor in real time, so
 * the recorder and active replay must remain mounted until capture settles. */
export const [recorderExportPending, setRecorderExportPending] =
  createSignal(false)

export const recorderTaskPending = () =>
  recorderSavePending() || recorderExportPending()

/** Whether the dock is mounted at all. The toolbar's recorder toggle. */
const [recorderVisibleValue, setRecorderVisibleValue] = persistentSignal(
  'recorder/visible',
  true,
)

export const recorderVisible = recorderVisibleValue

/**
 * Keep the controls that can finish the active operation mounted. Callers
 * outside the dock use this setter too, so the invariant belongs here rather
 * than only on the dock's close button.
 */
export function setRecorderVisible(visible: boolean): void {
  if (!visible && (isSessionRecording() || recorderTaskPending())) return
  setRecorderVisibleValue(visible)
}

/**
 * Whether the dock shows on the tablet deck layout, where it is hidden until
 * asked for from More (hooks/useWorkspaceTake.tsx). Its own key: showing it on
 * a tablet must not change what a desktop window shows, nor the other way.
 */
const [deckRecorderVisibleValue, setDeckRecorderVisibleValue] =
  persistentSignal('recorder/deck-visible', false)

export const deckRecorderVisible = deckRecorderVisibleValue

/**
 * Where the tablet recorder was dragged, `null` in its corner. Its own key,
 * like its visibility: a place picked on the desktop layout is the middle of
 * the flame here.
 */
export const [deckRecorderOffset, setDeckRecorderOffset] =
  persistentSignal<RecorderOffset | null>('recorder/deck-offset', null)

/**
 * The same rule as `setRecorderVisible`: nothing hides a running take's Stop.
 * Showing it puts it in its corner; a drag holds for as long as it is up.
 */
export function setDeckRecorderVisible(visible: boolean): void {
  if (!visible && (isSessionRecording() || recorderTaskPending())) return
  if (visible && !deckRecorderVisible()) setDeckRecorderOffset(null)
  setDeckRecorderVisibleValue(visible)
}

/**
 * Collapsed = the pill only, without the replay step list and the library.
 * Those are what make the dock tall once a session is loaded, and the pill
 * still carries the transport, so collapsing costs nothing but height.
 */
export const [recorderCollapsed, setRecorderCollapsed] = persistentSignal(
  'recorder/collapsed',
  false,
)

/** Resting opacity, 0.2–1. */
export const [recorderOpacity, setRecorderOpacity] = persistentSignal(
  'recorder/opacity',
  1,
)

/** Fade the dock while the canvas is animating or exporting, so it stays out
 *  of the shot. Hovering or focusing it brings it back (see the CSS). */
export const [recorderFadeOnPlayback, setRecorderFadeOnPlayback] =
  persistentSignal('recorder/fade-on-playback', true)

/**
 * Viewport position once the user has dragged the dock out of the bottom bar.
 * `null` means "still docked", which is the default and the layout the bar was
 * designed for — dragging is opt-in, and double-clicking the grip returns it.
 */
export const [recorderOffset, setRecorderOffset] =
  persistentSignal<RecorderOffset | null>('recorder/offset', null)

/**
 * The follow-cam: during a replay, spotlight the control each step touches and
 * caption the action (docs/channel-content-plan.md §7).
 *
 * A mode, not a behaviour — nobody wants their editor dimming itself while
 * they work, and a viewer who just wants the flame back can switch it off
 * mid-replay. On by default because a replay nobody can follow is the problem
 * it exists to solve.
 */
export const [followCamEnabled, setFollowCamEnabled] = persistentSignal(
  'recorder/follow-cam',
  true,
)

/**
 * Replay the agent's own rail: the running list of what it did and said,
 * rebuilt from the recorded actions.
 *
 * Off by default. It is the right frame for an Arcade take, where the point
 * is watching something reason its way through the editor, and pure clutter
 * over a session a person recorded by hand — and the recorder cannot tell the
 * two apart from the file alone.
 */
export const [agentRailEnabled, setAgentRailEnabled] = persistentSignal(
  'recorder/agent-rail',
  false,
)

export const MIN_RECORDER_OPACITY = 0.2

/** Opacity while the canvas is animating, when fading is on. Low enough to
 *  stay out of a recording, high enough to still be findable. */
export const FADED_RECORDER_OPACITY = 0.25

/** localStorage is user-writable and a NaN or 0 here would make the dock
 *  invisible with no way back, so the stored value is clamped on read. */
export function clampRecorderOpacity(value: number): number {
  if (!Number.isFinite(value)) return 1
  return Math.min(1, Math.max(MIN_RECORDER_OPACITY, value))
}

/**
 * Whether a replay glides between steps or cuts between them.
 *
 * A preference, so it survives a reload the way the follow-cam and agent-rail
 * toggles do, and OFF by default: with it off every code path here is the one
 * that ran before glides existed.
 */
export const [replayGlideEnabled, setReplayGlideEnabled] = persistentSignal(
  'recorder/replayGlide',
  false,
)
