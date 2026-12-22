import { batch } from 'solid-js'
import { deepClone } from '@/utils/clone'
import { isSessionRecording, withRecordingSuppressed } from './recorder'
import { tryValidateSonificationSnapshot } from './sonificationState'
import type { PlaybackClock } from './playWindows'
import type { RecordedSession, SessionViewSnapshot } from './schema'
import type { SonificationSnapshot } from './sonificationState'
import type { AudioWiringSnapshot } from '@/flame/schema/audioWiring'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { TimelineSnapshot } from '@/flame/schema/timeline'

export type ReplayAudioResources = {
  hasFileBuffer: boolean
  currentTrackName?: string
  hasLiveAnalyzer: boolean
}

/** Whether replay may need browser user activation for generated audio. */
export function sessionMayEnableSonification(
  session: RecordedSession,
): boolean {
  if (session.initialSonification?.enabled) return true
  return session.actions.some((action) => {
    if (
      action.id !== 'sonification.setEnabled' &&
      action.id !== 'sonification.setConfig'
    ) {
      return false
    }
    return tryValidateSonificationSnapshot(action.args[0])?.enabled === true
  })
}

/**
 * A session stores audio wiring, not audio bytes or microphone permission.
 * Never relabel and reuse an unrelated file merely because some buffer is
 * loaded; only enable the wiring when the required resource is truly present.
 */
export function canEnableReplayAudio(
  audio: AudioWiringSnapshot,
  resources: ReplayAudioResources,
): boolean {
  if (!audio.enabled) return false
  if (audio.source === 'mic') return resources.hasLiveAnalyzer
  return (
    resources.hasFileBuffer &&
    typeof audio.trackName === 'string' &&
    audio.trackName.length > 0 &&
    audio.trackName === resources.currentTrackName
  )
}

/**
 * The audio file a take wanted on that the viewer has not loaded, by the
 * name the take kept, or undefined. The wiring still replays; only the
 * reactivity waits for the file, so a replay can say which one to load.
 */
export function missingReplayAudioFile(
  audio: AudioWiringSnapshot,
  resources: ReplayAudioResources,
): string | undefined {
  if (!audio.enabled || audio.source !== 'file') return undefined
  const name = audio.trackName
  if (typeof name !== 'string' || name === '') return undefined
  return canEnableReplayAudio(audio, resources) ? undefined : name
}

export type ReplayAudioTarget = {
  setMapping: (mapping: AudioWiringSnapshot['mapping']) => void
  setSource: (source: AudioWiringSnapshot['source']) => void
  setEnabled: (enabled: boolean) => void
}

/** Apply only serializable wiring. Resource identity is intentionally absent
 * from the target: replay cannot rename or replace the file/microphone that
 * the viewer actually loaded. */
export function applyReplayAudioWiring(
  audio: AudioWiringSnapshot,
  resources: ReplayAudioResources,
  target: ReplayAudioTarget,
): void {
  const mayEnable = canEnableReplayAudio(audio, resources)
  batch(() => {
    // Never leave the previously selected resource live while its wiring is
    // replaced. Solid targets publish only the final batched state; generic
    // targets still see the safety-first disable before any replacement.
    target.setEnabled(false)
    target.setMapping(deepClone(audio.mapping))
    target.setSource(audio.source)
    if (mayEnable) target.setEnabled(true)
  })
}

/**
 * Where a session is replayed INTO. Deliberately not a `CommandContext`:
 * the caller decides what "load the initial document" and "run a command"
 * mean for its world —
 *
 *  - the live workspace loads via `history.replace` and executes against its
 *    own `cmdContext`,
 *  - a sandbox (tests, gallery previews — the portalScript.ts recipe) loads
 *    into its private store and executes against its private context.
 *
 * The timed step-by-step player (milestone M4) builds on this same target.
 */
export type ReplayTarget = {
  /**
   * Clear transient presentation state before the replay transaction starts.
   *
   * This intentionally runs before `beginBatch`: hover previews may have
   * temporarily replaced the visible document, and restoring them after the
   * session baseline loads would overwrite that baseline. A sandbox with no
   * transient UI can leave this unset.
   */
  prepare?: () => void
  /** Prime user-activation-gated resources synchronously from replay controls. */
  primeEffects?: (session: RecordedSession) => void
  loadInitial: (flame: FlameDescriptor) => void
  /**
   * Restore the two documents that are not the flame: the timeline's tracks
   * and config, and the audio wiring. Both are optional on the session (older
   * recordings predate them) and optional here (a sandbox may have neither) —
   * and when a session carries none, the target is NOT called, so replaying an
   * old recording leaves the viewer's timeline alone rather than clearing it.
   */
  loadTimeline?: (timeline: TimelineSnapshot) => void
  loadAudio?: (audio: AudioWiringSnapshot) => void
  loadSonification?: (sonification: SonificationSnapshot) => void
  loadView?: (view: SessionViewSnapshot) => void
  /** False rejects an untrusted action and aborts the replay. */
  execute: (id: string, args: unknown[]) => unknown
  /** The audio file `audio` wants on that this target has not loaded, if
   *  any (`missingReplayAudioFile`). Absent where there is nobody to tell. */
  missingAudio?: (audio: AudioWiringSnapshot) => string | undefined
  /**
   * The document as it stands, for a glide's starting point.
   *
   * Optional like everything else here: a sandbox with no renderer has nothing
   * to animate, and a target that leaves these unset replays by cutting
   * between states exactly as replay has always done.
   */
  readFlame?: () => FlameDescriptor
  /**
   * Animate from `from` to the document as it stands now, over `durationMs`,
   * and land on the document exactly.
   *
   * A glide is an EFFECT, never authorship: it writes through the workspace's
   * silent path, so it reaches neither the undo stack nor the recorder, and it
   * is never written into the user's timeline.
   */
  glide?: (from: FlameDescriptor, durationMs: number) => void
  /**
   * Settle a glide already in flight and hand back what the viewer can see.
   *
   * The next action has to be applied to the SETTLED document — applying it to
   * a half-interpolated one would bake an intermediate into the result — while
   * the glide that follows should start where the eye already is.
   */
  settleGlide?: () => FlameDescriptor | undefined
  /** Validate canonical action args without touching workspace state. */
  preflight?: (id: string, args: readonly unknown[]) => string | undefined
  /**
   * Bracket a run of applied actions so the whole thing lands as ONE undoable
   * step. The workspace maps these to the history's `startPreview`/`commit`;
   * a sandbox with no history can leave them unset. Without it, replaying a
   * long session buries the user's own undo stack under one entry per step.
   */
  /**
   * `onTakeover` is called when a user edit tries to write while a timed
   * replay is waiting between steps. The player uses it to stop its clock and
   * commit the replay prefix before the user gesture begins.
   */
  beginBatch?: (onTakeover: () => void) => void
  /**
   * Attribute synchronous flame-history writes to the open replay batch.
   * Workspaces with an ownership-aware history use this to distinguish replay
   * commands from an intervening user edit; simple sandboxes can omit it.
   */
  withBatchWrite?: <R>(fn: () => R) => R
  /**
   * Defer target-owned reactive side effects while a whole session or seek
   * prefix is rebuilt synchronously. The authored signals still reach their
   * final values; a live workspace can use this to avoid repeatedly creating
   * heavyweight resources (for example AudioContexts) for intermediate
   * states that are never presented to the viewer.
   */
  withDeferredEffects?: <R>(fn: () => R) => R
  endBatch?: () => void
  /** The timeline's transport, so a replay can pace the stretches a take
   *  played (recorder/replayPlayback.ts). */
  playback?: ReplayPlayback
}

/** How a replay paces the playhead through a play window. */
export type ReplayPlayback = {
  /** The playhead, and the loop and fps it plays by, as they stand now. */
  read: () => PlaybackClock & { frame: number }
  /** Put the playhead on `frame`, playing on the replay's clock, or paused. */
  hold: (frame: number, playing: boolean) => void
  /** Give the timeline its own clock back, playing or not. */
  release: () => void
}

/**
 * Apply a whole session instantly: initial document, then every action in
 * order, with no waiting. Suppressed from the recorder — replaying while
 * recording must not absorb the replayed actions into the new log.
 *
 * Replay fidelity is bounded by the session's `unnamedWriteCount`: a log
 * recorded with unnamed writes cannot reproduce them (they were never
 * captured), which is exactly what that count is for.
 */
export function replaySessionInstant(
  session: RecordedSession,
  target: ReplayTarget,
): boolean {
  if (isSessionRecording()) return false
  for (const action of session.actions) {
    if (target.preflight?.(action.id, action.args) !== undefined) return false
  }
  let batchOpen = false
  try {
    return withRecordingSuppressed(() => {
      target.primeEffects?.(session)
      target.prepare?.()
      target.beginBatch?.(() => {})
      batchOpen = true
      const apply = () => {
        loadSessionStart(session, target)
        for (const action of session.actions) {
          if (target.execute(action.id, deepClone(action.args)) === false) {
            return false
          }
        }
        return true
      }
      const applyInBatch = () => target.withBatchWrite?.(apply) ?? apply()
      return target.withDeferredEffects?.(applyInBatch) ?? applyInBatch()
    })
  } finally {
    if (batchOpen) target.endBatch?.()
  }
}

/** Put the target into the state the session was recorded from: flame, then
 *  the timeline and audio wiring the session carries (if any). Shared with the
 *  step-by-step player, whose every rebuild starts the same way. */
export function loadSessionStart(
  session: RecordedSession,
  target: ReplayTarget,
): void {
  target.loadInitial(deepClone(session.initial))
  if (session.initialTimeline && target.loadTimeline) {
    target.loadTimeline(deepClone(session.initialTimeline))
  }
  if (session.initialAudio && target.loadAudio) {
    target.loadAudio(deepClone(session.initialAudio))
  }
  // Presentation loads first: an enabled sonification baseline deliberately
  // reveals its reachable stop control, so a saved closed sidebar must not be
  // allowed to hide it again immediately afterwards.
  if (session.initialView && target.loadView) {
    target.loadView(deepClone(session.initialView))
  }
  if (session.initialSonification && target.loadSonification) {
    target.loadSonification(deepClone(session.initialSonification))
  }
}
