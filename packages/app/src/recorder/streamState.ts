/**
 * What one seat's recorder holds: the take it is recording, the signals the
 * panels read, and the size accounting that keeps a take under the session
 * limit without serializing it after every step. The recorder itself, and
 * every rule about what becomes a step, is recorder/recorder.ts.
 */

import { createSignal } from 'solid-js'
import { latestSchemaVersion } from '@/flame/schema/flameSchema'
import { VERSION } from '@/version'
import { SESSION_FORMAT_VERSION } from './schema'
import { uncapturedJsonChars, uncapturedSessionFields } from './uncapturedSteps'
import type { Accessor, Setter } from 'solid-js'
import type { RecordedAction, RecordedSession, SessionViewSnapshot, UncapturedStep, } from './schema'
import type { SonificationSnapshot } from './sonificationState'
import type { UncapturedLog } from './uncapturedSteps'
import type { AudioWiringSnapshot } from '@/flame/schema/audioWiring'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { TimelineSnapshot } from '@/flame/schema/timeline'
import type { SeatId } from '@/seats/seatId'

export type ActiveRecording = {
  startedAt: number
  createdAt: string
  /** Undo-journal watermark at record start: entries with a greater seq were
   *  created during this session, and only those can an undo replay against. */
  baselineSeq: number
  initial: FlameDescriptor
  initialTimeline?: TimelineSnapshot
  initialAudio?: AudioWiringSnapshot
  initialSonification?: SonificationSnapshot
  initialView?: SessionViewSnapshot
  actions: RecordedAction[]
  /** Compact encoded lengths let the hot recording path enforce the 8 MiB
   * session budget without serializing the initial flame after every click. */
  actionJsonChars: number[]
  actionJsonCharsTotal: number
  /** Beside `actions`: the journal stamp of the newest flame history entry
   *  each step's command pushed, so a step can be found again from its entry
   *  once the command is long done (see `amendStepForEntryIn`). */
  actionEntrySeqs: (number | undefined)[]
  /** Compact size of this session with an empty action list and nothing
   * uncaptured. Action and uncaptured-step deltas are added to this baseline. */
  baseJsonChars: number
  uncaptured: UncapturedLog
  /** High-frequency effects report once per take instead of once per frame. */
  unreplayableKeys: Set<string>
}

/**
 * One recording per seat.
 *
 * Everything that used to be module-level state lives here, except the two
 * re-entrancy counters in recorder.ts: nesting and suppression are properties of the
 * call stack, not of a store, so a command inside a command is nested no
 * matter which seat it hits. `suppressDepth` is deliberately conservative — it
 * suppresses every stream — which only over-suppresses when a replay runs on
 * one seat while another records live, and nothing does that today.
 */
export type StreamState = {
  readonly id: SeatId
  active: ActiveRecording | undefined
  /** See `getLiveWorkspaceMutationGeneration`: per seat, because a replay on
   *  one seat must not read edits on the other as a viewer takeover. */
  liveWorkspaceMutationGeneration: number
  /** A narration sentence waiting to caption the next real step. Only ever
   *  set while `narrationAsStep()` is off; see recorder/narrationMode.ts. */
  pendingNarration: string | undefined
  /** Index of the action logged for the top-level command currently running,
   *  so that command can retract it (see `reportUnreplayableIn`). */
  pendingActionIndex: number | undefined
  /** A command has run since the current gesture opened, so the entry that
   *  gesture eventually pushes is accounted for by the log. */
  gestureClaimed: boolean
  /**
   * Actions of the current gesture that a repeat can fold into, by
   * `${id} ${key}`. Cleared whenever a history entry lands, so folding can
   * never cross an undo step. Keyed rather than a single "last action"
   * because a gesture can drive more than one target in turn.
   */
  coalesceAnchors: Map<string, number>
  isRecording: Accessor<boolean>
  setIsRecording: Setter<boolean>
  actionCount: Accessor<number>
  setActionCount: Setter<number>
  unnamedWriteCount: Accessor<number>
  setUnnamedWriteCount: Setter<number>
  uncapturedSteps: Accessor<readonly UncapturedStep[]>
  setUncapturedSteps: Setter<readonly UncapturedStep[]>
  lastSession: Accessor<RecordedSession | undefined>
  setLastSession: Setter<RecordedSession | undefined>
}

/** A seat's recorder state, idle, with its signals. */
export function createStreamState(id: SeatId): StreamState {
  const [isRecording, setIsRecording] = createSignal(false)
  const [actionCount, setActionCount] = createSignal(0)
  const [unnamedWriteCount, setUnnamedWriteCount] = createSignal(0)
  const [uncapturedSteps, setUncapturedSteps] = createSignal<
    readonly UncapturedStep[]
  >([])
  const [lastSession, setLastSession] = createSignal<RecordedSession>()
  const created: StreamState = {
    id,
    active: undefined,
    liveWorkspaceMutationGeneration: 0,
    pendingNarration: undefined,
    pendingActionIndex: undefined,
    gestureClaimed: false,
    coalesceAnchors: new Map(),
    isRecording,
    setIsRecording,
    actionCount,
    setActionCount,
    unnamedWriteCount,
    setUnnamedWriteCount,
    uncapturedSteps,
    setUncapturedSteps,
    lastSession,
    setLastSession,
  }
  return created
}

export function elapsedMs(rec: ActiveRecording): number {
  return Math.max(0, globalThis.performance.now() - rec.startedAt)
}

export function sessionFrom(rec: ActiveRecording): RecordedSession {
  return {
    version: SESSION_FORMAT_VERSION,
    app: { version: VERSION, flameSchemaVersion: latestSchemaVersion },
    createdAt: rec.createdAt,
    initial: rec.initial,
    initialTimeline: rec.initialTimeline,
    initialAudio: rec.initialAudio,
    initialSonification: rec.initialSonification,
    initialView: rec.initialView,
    actions: rec.actions,
    ...uncapturedSessionFields(rec.uncaptured),
  }
}

/** Size of the compact JSON validated by schema.ts. `baseJsonChars` already
 * includes the `[]` brackets around an empty action list; adding actions only
 * adds their bodies and the commas between them. */
export function compactSessionChars(rec: ActiveRecording): number {
  return (
    rec.baseJsonChars +
    rec.actionJsonCharsTotal +
    Math.max(0, rec.actions.length - 1) +
    uncapturedJsonChars(rec.uncaptured)
  )
}

export function candidateCompactSessionChars(
  rec: ActiveRecording,
  actionChars: number,
  replacingIndex?: number,
): number {
  if (replacingIndex === undefined) {
    return (
      compactSessionChars(rec) +
      actionChars +
      (rec.actions.length === 0 ? 0 : 1)
    )
  }
  return (
    compactSessionChars(rec) -
    (rec.actionJsonChars[replacingIndex] ?? 0) +
    actionChars
  )
}

/**
 * Put a step into the take beside the running command's own, before it or
 * after it, at the same moment: what the Undo of a load stops and shows
 * besides the snapshot it leaves (commands/builtins/history.ts). The
 * command's step moves up one when the new one goes before it.
 */
export function insertBesidePending(
  s: StreamState,
  rec: ActiveRecording,
  where: 'before' | 'after',
  snapshot: { action: RecordedAction; jsonChars: number },
): void {
  const index = s.pendingActionIndex
  if (index === undefined) return
  const at = where === 'before' ? index : index + 1
  rec.actions.splice(at, 0, snapshot.action)
  rec.actionEntrySeqs.splice(at, 0, undefined)
  rec.actionJsonChars.splice(at, 0, snapshot.jsonChars)
  rec.actionJsonCharsTotal += snapshot.jsonChars
  if (where === 'before') s.pendingActionIndex = index + 1
  s.coalesceAnchors = new Map()
  s.setActionCount(rec.actions.length)
}

/**
 * Take a step out of the take. Every index past it moves down one: the
 * running command's own step follows (or is gone, when it was this one), and
 * the anchors a drag folds into are dropped, so nothing written later lands
 * on the step beside the one it belongs to.
 */
export function removeAction(
  s: StreamState,
  rec: ActiveRecording,
  index: number,
): void {
  rec.actions.splice(index, 1)
  rec.actionEntrySeqs.splice(index, 1)
  const [removedChars = 0] = rec.actionJsonChars.splice(index, 1)
  rec.actionJsonCharsTotal -= removedChars
  const pending = s.pendingActionIndex
  if (pending !== undefined && pending >= index) {
    s.pendingActionIndex = pending === index ? undefined : pending - 1
  }
  s.coalesceAnchors = new Map()
  s.setActionCount(rec.actions.length)
}
