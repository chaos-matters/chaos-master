import { createSignal } from 'solid-js'
import { deepClone } from '@/utils/clone'
import { glideMsForAction, selfGlideOf } from './glide'
import { NARRATION_COMMAND_ID } from './narrationMode'
import { createPlayerPlayWindows } from './playerPlayWindows'
import { getLiveWorkspaceMutationGeneration, isSessionRecording, withRecordingSuppressed, } from './recorder'
import { loadSessionStart } from './replay'
import { createReplayGlideLease } from './replayGlideLease'
import { isReplaySkip } from './replaySkip'
import type { ReplayGlideOptions } from './glide'
import type { ReplayTarget } from './replay'
import type { RecordedAction, RecordedSession } from './schema'
import type { GlideSwitches } from '@/flame/glide/types'

/**
 * Timed playback of a recorded session (semantic-recorder-plan, M4).
 *
 * Transport controls rather than a bare `run()`, for the same reasons the
 * Home portal needs them: the viewer scrubs, pauses, and takes over. The
 * shape follows `portalScript.ts`'s `PortalScriptRun`, which already proved
 * this model against the real command registry.
 *
 * Two rules the rest of the design hangs off:
 *
 *  - **Backwards is a rebuild, not an undo.** Actions are writes, not
 *    reversible edits, so landing on "the state after step N" means replaying
 *    `initial` plus the first N+1 actions. Same conclusion `portalScript`'s
 *    `seek` reached.
 *  - **A run is one undo step.** Every applied batch is bracketed by the
 *    target's `beginBatch`/`endBatch`, which the workspace maps to the
 *    history's `startPreview`/`commit`. Otherwise replaying a 200-step
 *    session would bury the user's own history under 200 entries, and
 *    "watch it, then carry on from here" — the point of the feature — would
 *    be unusable.
 */

/**
 * Longest wait between two steps, however long the human paused for.
 *
 * Raised with the floor below rather than independently: a floor close to the
 * ceiling squeezes every gap into a narrow band and erases whatever rhythm the
 * recording had, so the two have to move together.
 */
export const MAX_STEP_GAP_MS = 2000

/**
 * Shortest wait between two steps, however fast they were recorded.
 *
 * A person cannot issue two commands three milliseconds apart; an agent does
 * nothing else. A real lesson put `flame.addTransform` and four
 * `setVariationParams` calls inside 26 ms, and replayed at that speed there is
 * nothing to see: the follow-cam needs LAYOUT_SETTLE_MS (400) just to measure
 * its target, and the browser paints at most once across the whole burst.
 *
 * Applied to the RECORDED gap, before playback speed divides it. The floor
 * repairs the recording; speed is then the viewer's business as usual. Putting
 * it after the division instead would pin every step of an agent take to the
 * floor at every speed — the 4x button would do nothing on exactly the takes
 * that need it, because every one of their gaps is under the floor.
 */
export const MIN_STEP_GAP_MS = 800

/**
 * Reading speed for a caption, not for a book: ~170 words per minute.
 *
 * The usual 240 wpm figure assumes prose is all the reader is doing. Here the
 * flame is changing underneath the sentence, which is the entire point, so a
 * viewer is splitting attention between the two.
 */
export const NARRATION_MS_PER_WORD = 350

/** Even three words deserve to be seen, and read twice. */
export const NARRATION_MIN_HOLD_MS = 2000

/**
 * ...and even a paragraph does not get to stop the show.
 *
 * A sentence long enough to hit this cap is one the agent should have split in
 * two, which the lesson brief now asks for; the cap is what stops one that was
 * not from eating MAX_REPLAY_VIDEO_DURATION_MS on its own. The transport is
 * right there for a viewer who wants longer.
 */
export const NARRATION_MAX_HOLD_MS = 7000

/**
 * The sentence this step says out loud, in either recording mode.
 *
 * With `narrationAsStep` on, a sentence is its own `lesson.note` step. With it
 * off the recorder attaches it to the step it introduces as a `note`, and a
 * human author can type one there too. Both are prose somebody is meant to
 * read, so both are paced the same way.
 */
function narrationText(action: RecordedAction): string | undefined {
  if (action.id === NARRATION_COMMAND_ID) {
    const [text] = action.args
    if (typeof text === 'string' && text.trim() !== '') return text
  }
  const note = action.note
  return note !== undefined && note.trim() !== '' ? note : undefined
}

/**
 * The reading hold this step earns, or undefined when it says nothing.
 *
 * Exported for the tail of a video: the closing sentence has no step after it
 * to be the dwell on, so without this a take ends on the words the whole
 * lesson was building to for however long the default tail happens to be.
 */
export function narrationHoldFor(
  action: RecordedAction,
  speed: number,
): number | undefined {
  const text = narrationText(action)
  return text === undefined ? undefined : narrationHoldMs(text) / speed
}

function narrationHoldMs(text: string): number {
  const words = text.trim().split(/\s+/).length
  return Math.min(
    NARRATION_MAX_HOLD_MS,
    Math.max(NARRATION_MIN_HOLD_MS, words * NARRATION_MS_PER_WORD),
  )
}

/**
 * How long to hold the LAST step before playback calls itself finished.
 *
 * Every other step is held by the gap before the step that follows it. The
 * last one has no successor, so it was applied and playback declared itself
 * finished in the same tick — the end card opened over the sentence the whole
 * lesson was built to land on. The video exporter already grew its tail for
 * exactly this; this is the same beat for the live player, and it is the same
 * function so the two cannot disagree.
 *
 * Only a hold the take itself asked for — an authored `holdMs`, or the reading
 * time of a closing sentence. A silent last step finishes as it always has: a
 * default beat here would have to be added to the exporter's tail as well, and
 * at 0.5x it exceeded that tail and ran the interface capture past the
 * duration its own schedule validated the encoder budget against.
 */
export function closingHoldMs(
  last: RecordedAction | undefined,
  speed: number,
): number | undefined {
  if (!last) return undefined
  if (last.holdMs !== undefined) return last.holdMs / speed
  return narrationHoldFor(last, speed)
}

/**
 * How long to wait before applying `next` — which is the dwell on `previous`.
 *
 * That inversion is the whole subtlety here, and getting it wrong is what made
 * agent lessons unwatchable: a recorded gap is time the viewer spends looking
 * at the step BEFORE it. An agent thinks for fifteen seconds, writes a
 * sentence, then edits in a burst, so the pause was being spent holding the
 * previous burst's last edit while the sentence it produced was replaced a
 * millisecond later. Six narration steps in one real lesson shared 10.3 ms of
 * screen time between them.
 *
 * The rules, in order:
 *
 *  - An authored `holdMs` on the previous step wins and is not clamped in
 *    either direction. Pacing is authorial; `holdMs: 0` means zero.
 *  - A previous step that says something is held long enough to read.
 *  - Otherwise the measured gap, clamped at both ends: MAX so a thinking pause
 *    does not stall playback, MIN so a machine's burst is watchable.
 *
 * The floor is skipped where it would do harm: before the first step, whose
 * gap is a lead-in rather than a dwell on anything, and between two actions
 * sharing a timestamp, which is how a companion pair says it is one gesture
 * and not two. A narration hold and an authored hold both ignore the ceiling —
 * a sentence nobody can finish reading is the bug being fixed.
 *
 * Shared with `createReplayVideoSchedule` so a live replay and an exported
 * video cannot drift — `replayInterfaceVideo` validates its encoder budget
 * from the schedule and then screen-records the live player, so a difference
 * between the two overruns the capture. `glideMs` is subtracted here, at the
 * single owner of cadence, rather than at the call sites, for exactly that
 * reason: see {@link glideMsForAction} for where the number comes from.
 *
 * `playing`: the take's timeline played across the gap (a play window,
 * recorder/playWindows.ts), so the replay waits the real gap divided by speed,
 * with no floor, ceiling, hold or glide, and lands on the recorded frame.
 */
export function stepGapMs(
  previous: RecordedAction | undefined,
  next: RecordedAction | undefined,
  speed: number,
  glideMs = 0,
  playing = false,
): number {
  if (!next) return 0
  if (playing && previous) return Math.max(0, next.t - previous.t) / speed
  const base = rawStepGapMs(previous, next, speed)
  if (glideMs <= 0) return base
  // A glide is presentation spent INSIDE the dwell it precedes, not extra time
  // on top of it: the transition into a step is part of looking at that step.
  // Adding it instead would stretch a take past the duration its own schedule
  // validated the encoder budget against.
  //
  // The floor never RAISES a gap — an authored `holdMs: 0` still means zero —
  // so a take with glides on is the same length or shorter, never longer.
  const floor = Math.min(base, MIN_STEP_GAP_MS)
  return Math.max(floor, base - glideMs)
}

function rawStepGapMs(
  previous: RecordedAction | undefined,
  next: RecordedAction,
  speed: number,
): number {
  if (previous?.holdMs !== undefined) return previous.holdMs / speed
  const sentence = previous === undefined ? undefined : narrationText(previous)
  if (sentence !== undefined) return narrationHoldMs(sentence) / speed
  const measured = Math.max(0, previous ? next.t - previous.t : next.t)
  const paced =
    previous !== undefined && previous.t !== next.t
      ? Math.max(MIN_STEP_GAP_MS, measured)
      : measured
  return Math.min(MAX_STEP_GAP_MS, paced / speed)
}

/** Playback speeds the panel offers. 1 = the pace it was recorded at. */
export const PLAYBACK_SPEEDS = [0.5, 1, 2, 4] as const

export type SessionPlayer = {
  readonly play: () => void
  readonly pause: () => void
  /** Rebuild the document as of `index` (-1 = the initial flame). */
  readonly seek: (index: number) => void
  /** Stop and close the open batch; the document stays where it is. */
  readonly stop: () => void
  /** Index of the last applied action; -1 = only the initial flame. */
  readonly stepIndex: () => number
  /** The action just applied, or undefined at the initial flame. What the
   *  follow-cam reads to know where to point and what to caption. */
  readonly currentAction: () => RecordedAction | undefined
  readonly isPlaying: () => boolean
  readonly isFinished: () => boolean
  /** Human-readable reason the last action was rejected, if any. */
  readonly lastError: () => string | undefined
  /** The steps applied so far that their command refused, by index, each
   *  with the reason. A skipped step changed nothing; the replay went on. */
  readonly skipped: () => ReadonlyMap<number, string>
  /** The viewer's Glide switches, whatever the take has switched meanwhile. */
  readonly viewerGlideSwitches: () => GlideSwitches
  readonly total: number
}

export type SessionPlayerOptions = {
  /**
   * Read when the wait for each step is scheduled, so the panel can change it
   * mid-run. The already-pending wait keeps the old speed, so a change lands
   * on the step after it — at most one gap late, which MAX_STEP_GAP_MS bounds.
   */
  speed?: () => number
  /** Reveal/prepare the UI immediately before the matching command runs. */
  beforeAction?: (action: RecordedAction) => void
  onFinished?: () => void
  onError?: (message: string) => void
  /**
   * Whether steps glide into place, read afresh for each step so the panel's
   * toggle lands on the next one rather than on the next Play.
   *
   * Off is the behaviour replay has always had: every step is a cut. The
   * duration it produces is SUBTRACTED from the dwell that follows, so turning
   * it on never makes a take longer.
   */
  glide?: () => ReplayGlideOptions
}

export function createSessionPlayer(
  session: RecordedSession,
  target: ReplayTarget,
  options: SessionPlayerOptions = {},
): SessionPlayer {
  const actions = session.actions
  const [stepIndex, setStepIndex] = createSignal(-1)
  const [isPlaying, setIsPlaying] = createSignal(false)
  const [isFinished, setIsFinished] = createSignal(false)
  const [lastError, setLastError] = createSignal<string>()
  const [skipped, setSkipped] = createSignal<ReadonlyMap<number, string>>(
    new Map(),
  )

  /** Note whether step `index` ran or was skipped, and why. */
  function markStep(index: number, reason: string | undefined): void {
    const current = skipped()
    if (current.get(index) === reason) return
    const next = new Map(current)
    if (reason === undefined) next.delete(index)
    else next.set(index, reason)
    setSkipped(next)
  }
  const [actionPublished, setActionPublished] = createSignal(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  let batchOpen = false
  /** Mutation stamp at the last player-controlled settled prefix. While a
   *  timed batch is open, history ownership handles takeover synchronously;
   *  after Pause/seek/stop, this detects edits made with no owner to notify. */
  let settledMutationGeneration = getLiveWorkspaceMutationGeneration()
  /**
   * Has `session.initial` been loaded into the target yet? Until it has, the
   * document is whatever the viewer was editing, and applying actions to that
   * replays the session against the wrong flame. Every path that moves
   * forwards checks this first.
   */
  let baselineLoaded = false
  /** The take's play windows, paced as the artwork export paces them. */
  const windows = createPlayerPlayWindows(actions, target.playback, {
    isPlaying: () => isPlaying(),
    speed: () => speed(),
    respeed: (waitMs) => {
      const next = stepIndex() + 1
      if (next >= actions.length) return
      clearTimeout(timer)
      armStep(next, waitMs)
    },
  })
  /** Where a replay Pause stopped the take's clock inside a window. */
  let resumeAt: number | undefined
  /** The viewer's Glide switches, held from the first step until the replay
   *  ends; meanwhile the take's own steps switch them. */
  const glideLease = createReplayGlideLease()

  const speed = () => {
    const value = options.speed?.() ?? 1
    return value > 0 ? value : 1
  }

  const withBatchWrite = <R>(fn: () => R): R => {
    if (target.withBatchWrite) return target.withBatchWrite(fn)
    return fn()
  }

  const withDeferredEffects = <R>(fn: () => R): R => {
    if (target.withDeferredEffects) return target.withDeferredEffects(fn)
    return fn()
  }

  /**
   * A user edit owns the document from this point onward. Stop the timer and
   * commit the replay prefix synchronously, before history evaluates that
   * edit. This is intentionally separate from `pause()` because ownership can
   * be relinquished from inside history while the player is between steps.
   */
  function takeOverByUser(
    preservePublishedAction = false,
    preserveBaseline = false,
  ) {
    // Land the glide before the user's edit is evaluated, so their change is
    // made to the state the recording reached rather than to a frame of the
    // animation that happened to be on screen.
    target.settleGlide?.()
    if (preserveBaseline) {
      // A replay Pause stops the take's clock here; Resume carries on from it.
      resumeAt = windows.now()
      if (resumeAt !== undefined) windows.holdAt(resumeAt, false)
    } else {
      // An edit ends the replay: paused where it is, the viewer's switches.
      endReplayState(true)
    }
    windows.stopClock()
    setIsPlaying(false)
    setIsFinished(false)
    if (!preservePublishedAction) setActionPublished(false)
    // A live edit forks away from the known recorded prefix. The next Play
    // must rebuild from `session.initial`; otherwise it would apply the
    // remaining recorded actions on top of the user's divergent document.
    // An intentional Pause is different: no external mutation occurred, so
    // Resume may continue from the already-known prefix without flicker.
    if (!preserveBaseline) baselineLoaded = false
    clearTimer()
    closeBatch()
  }

  function openBatch() {
    if (batchOpen) return
    glideLease.hold()
    // Suppressed like every other write the replay makes: opening the batch
    // opens a history preview, and a preview opened outside suppression reads
    // as a person's gesture, which takes the flame off a glide in flight and
    // leaves it on a half-way frame for the next step to land on.
    withRecordingSuppressed(() => {
      target.prepare?.()
      target.beginBatch?.(takeOverByUser)
    })
    batchOpen = true
  }

  function closeBatch() {
    if (!batchOpen) return
    batchOpen = false
    target.endBatch?.()
    settledMutationGeneration = getLiveWorkspaceMutationGeneration()
  }

  function invalidateEditedBaseline(): void {
    if (
      baselineLoaded &&
      getLiveWorkspaceMutationGeneration() !== settledMutationGeneration
    ) {
      baselineLoaded = false
    }
  }

  function rejectAction(index: number, error?: unknown): false {
    const detail = error instanceof Error ? `: ${error.message}` : ''
    const message = `Step ${index + 1} could not be replayed${detail}`
    console.warn(`[recorder] ${message}`, error)
    setLastError(message)
    setIsPlaying(false)
    setIsFinished(false)
    clearTimer()
    closeBatch()
    endReplayState(true)
    options.onError?.(message)
    return false
  }

  function rejectBeforeStart(index: number, reason: string): false {
    const step = index >= 0 ? `Step ${index + 1}: ` : ''
    const message = `${step}${reason}`
    setLastError(message)
    setIsPlaying(false)
    setIsFinished(false)
    clearTimer()
    closeBatch()
    endReplayState(true)
    options.onError?.(message)
    return false
  }

  function preflight(): boolean {
    if (isSessionRecording()) {
      return rejectBeforeStart(
        -1,
        'Stop the active recording before starting a replay',
      )
    }
    for (let index = 0; index < actions.length; index++) {
      const action = actions[index]!
      const reason = target.preflight?.(action.id, action.args)
      if (reason !== undefined) return rejectBeforeStart(index, reason)
    }
    return true
  }

  /** A step that ran, one its command refused (`skipped`, with why), or one
   *  that cannot be replayed. */
  type ActionExecution =
    | { ok: true; skipped?: string }
    | { ok: false; error: unknown }

  /** Execute without publishing transport state. Replay stays unrecorded. */
  function executeAction(
    action: RecordedAction,
    prepareUi: boolean,
  ): ActionExecution {
    if (isSessionRecording()) {
      return {
        ok: false,
        error: new Error('Stop the active recording before continuing replay'),
      }
    }
    try {
      const ran = withRecordingSuppressed(() =>
        withBatchWrite(() => {
          if (prepareUi) options.beforeAction?.(action)
          return target.execute(action.id, deepClone(action.args))
        }),
      )
      if (ran === false) return { ok: false, error: undefined }
      return isReplaySkip(ran)
        ? { ok: true, skipped: ran.skipped }
        : { ok: true }
    } catch (error) {
      return { ok: false, error }
    }
  }

  /** Run step `index` on the frame the take ran it on, then follow the
   *  window the gap after it is in. A step whose command glides itself is
   *  run with the glide `glideMs` asks for, not the one it recorded. */
  function runStep(
    index: number,
    prepareUi: boolean,
    glideMs?: number,
  ): ActionExecution {
    const recorded = actions[index]!
    const selfGlide = selfGlideOf(recorded.id)
    const action =
      selfGlide === undefined || glideMs === undefined
        ? recorded
        : {
            ...recorded,
            args: selfGlide.withDurationMs(recorded.args, glideMs),
          }
    windows.holdAt(action.t, true)
    const result = glideLease.step(() => executeAction(action, prepareUi))
    if (result.ok) {
      markStep(index, result.skipped)
      windows.afterStep(index)
    }
    return result
  }

  /** The playback is no longer the replay's: its own clock, the viewer's
   *  Glide switches. A replay ended early pauses a window where it is. */
  function endReplayState(early = false): void {
    windows.stopClock()
    resumeAt = undefined
    windows.release(early)
    glideLease.release()
  }

  /** How long the transition INTO `index` should take. 0 = a cut. */
  function glideMsFor(action: RecordedAction | undefined): number {
    const settings = options.glide?.()
    if (!settings || !settings.enabled) return 0
    if (target.glide === undefined) return 0
    return glideMsForAction(action, settings)
  }

  /** Apply one visible action, including follow-cam preparation/publication. */
  function applyAction(index: number): boolean {
    const action = actions[index]
    if (!action) return false
    // A step that glides itself is the one glide of its change: the player
    // hands it the duration it would have glided for (its own recorded one
    // first) and neither settles nor glides around it. The command settles
    // what is in flight itself, keeping the frame the viewer could see.
    if (selfGlideOf(action.id) !== undefined) {
      const glides = options.glide?.().enabled === true
      const result = runStep(
        index,
        true,
        glides ? glideMsFor(action) : undefined,
      )
      if (!result.ok) return rejectAction(index, result.error)
      setStepIndex(index)
      setActionPublished(true)
      return true
    }
    // Settled BEFORE the command runs, whether or not THIS step animates. A
    // glide is subtracted from the gap that precedes it, so a step can be due
    // while the previous transition is still moving; a cut applied underneath
    // one is overwritten frame by frame and then undone by that transition's
    // own settle, and the viewer sees the step it cut to appear and vanish.
    const settled = target.settleGlide?.()
    // What the viewer can currently see, so the animation starts from there
    // while the step itself lands on the state the recording describes.
    const from = options.glide?.().enabled
      ? (settled ?? target.readFlame?.())
      : undefined
    const start = from === undefined ? undefined : deepClone(from)
    const result = runStep(index, true)
    if (!result.ok) return rejectAction(index, result.error)
    // Timed once the step ran, at its tier: the one the dwell and render use.
    const durationMs = start === undefined ? 0 : glideMsFor(action)
    if (start !== undefined && durationMs > 0) target.glide?.(start, durationMs)
    setStepIndex(index)
    setActionPublished(true)
    return true
  }

  function rebuildToNow(index: number): boolean {
    try {
      withRecordingSuppressed(() => {
        withBatchWrite(() => {
          loadSessionStart(session, target)
        })
      })
    } catch (error) {
      return rejectAction(Math.max(0, index), error)
    }
    baselineLoaded = true
    setStepIndex(-1)
    setSkipped(new Map())
    setActionPublished(false)
    // Every take starts paused, and with the Glide switches the viewer had:
    // the steps before the seek point set them again as the take did.
    windows.reset()
    resumeAt = undefined
    windows.release()
    glideLease.reset()

    // Rebuild the historical prefix silently. Preparing and publishing every
    // intermediate action made a seek through N steps scroll/focus the UI N
    // times and re-render the transport N times, even though only the state at
    // the destination is visible. If a prefix action fails, publish the last
    // state that did apply before reporting the exact attempted step.
    // Nothing glides into a rebuild, a step that glides itself included: its
    // glide would write its frames over the steps rebuilt after it.
    for (let i = 0; i < index; i++) {
      if (!actions[i]) return false
      const result = runStep(i, false, 0)
      if (!result.ok) {
        setStepIndex(i - 1)
        return rejectAction(i, result.error)
      }
    }

    // The terminal action is the only seek step the viewer sees, so it alone
    // receives follow-cam preparation and becomes the published current step.
    if (index < 0) return true
    if (!actions[index]) return false
    const result = runStep(index, true, 0)
    if (!result.ok) {
      setStepIndex(index - 1)
      return rejectAction(index, result.error)
    }
    setStepIndex(index)
    setActionPublished(true)
    return true
  }

  /** Rebuilds are synchronous state reconstruction, not visible playback.
   *  Defer target-owned resources until the destination state is known. */
  function rebuildTo(index: number): boolean {
    // A rebuild is not something anyone watches, so nothing glides into it —
    // and a glide still running would write over the state being rebuilt.
    target.settleGlide?.()
    return withDeferredEffects(() => rebuildToNow(index))
  }

  /** How long to wait before applying `index`. See {@link stepGapMs}. */
  function gapBefore(index: number): number {
    const previous = index > 0 ? actions[index - 1] : undefined
    // The glide subtracted here is the one INTO `previous`: it is spent at the
    // start of the dwell on that step, not added to it.
    return stepGapMs(
      previous,
      actions[index],
      speed(),
      glideMsFor(previous),
      windows.inWindow(),
    )
  }

  function finish() {
    setIsPlaying(false)
    setIsFinished(true)
    closeBatch()
    // A take that ended playing leaves the timeline playing, on its own clock.
    endReplayState()
    options.onFinished?.()
  }

  function armStep(next: number, wait: number) {
    timer = setTimeout(() => {
      if (!isPlaying()) return
      windows.stopClock()
      if (!applyAction(next)) return
      scheduleNext()
    }, wait)
  }

  function scheduleNext() {
    const next = stepIndex() + 1
    // Inside a window, wait the take's own time from where its clock stopped.
    const from = resumeAt ?? actions[stepIndex()]?.t
    resumeAt = undefined
    const paced =
      windows.inWindow() && from !== undefined
        ? windows.startClock(from, actions[next]?.t ?? Number.POSITIVE_INFINITY)
        : undefined
    if (next >= actions.length) {
      // Hold the last step before finishing, rather than finishing on the same
      // tick that applied it. `isPlaying` stays true through the hold, because
      // it is still playing — the final beat — so Pause cancels it like any
      // other gap.
      const hold = closingHoldMs(actions.at(-1), speed()) ?? 0
      if (hold <= 0) {
        finish()
        return
      }
      timer = setTimeout(() => {
        if (!isPlaying()) return
        finish()
      }, hold)
      return
    }
    armStep(next, paced ?? gapBefore(next))
  }

  function clearTimer() {
    clearTimeout(timer)
    timer = undefined
  }

  return {
    play() {
      if (isPlaying() || actions.length === 0) return
      setIsFinished(false)
      setLastError(undefined)
      if (!preflight()) return
      invalidateEditedBaseline()
      // Load the flame the session was recorded against before the first step
      // (otherwise the steps land on the viewer's own document), and start
      // over when Play is pressed on the last step — so the button always does
      // something rather than sitting dead at the end.
      if (!baselineLoaded || stepIndex() >= actions.length - 1) {
        openBatch()
        if (!rebuildTo(-1)) return
      }
      openBatch()
      // This is still inside the Play click. Prime browser-gated resources
      // now; the first timed action runs in a later task after transient user
      // activation has expired on strict autoplay engines.
      target.primeEffects?.(session)
      setIsPlaying(true)
      // Resuming inside a window plays on from the frame the Pause held.
      windows.holdAt(resumeAt ?? actions[stepIndex()]?.t ?? 0, true)
      scheduleNext()
    },
    pause() {
      if (!isPlaying()) return
      // Commit what has been applied: undo becomes available again, and the
      // user can edit on from here (the "fork from step N" case).
      takeOverByUser(true, true)
    },
    seek(index) {
      clearTimer()
      windows.stopClock()
      resumeAt = undefined
      setIsFinished(false)
      setLastError(undefined)
      if (!preflight()) return
      invalidateEditedBaseline()
      const clamped = Math.min(
        actions.length - 1,
        Math.max(-1, Math.floor(index)),
      )
      openBatch()
      if (baselineLoaded && clamped > stepIndex()) {
        // Forwards is already the state we are in plus the missing actions.
        // Rebuilding from `initial` here would make stepping through a
        // 200-step session quadratic — and visibly flicker, since each step
        // would reload the initial flame before replaying up to it.
        for (let i = stepIndex() + 1; i <= clamped; i++) {
          if (!applyAction(i)) return
        }
      } else {
        // Backwards, or re-seeking the step we are on — which is how the user
        // discards their own edits and gets the recorded state back.
        if (!rebuildTo(clamped)) return
      }
      target.primeEffects?.(session)
      // Landing inside a window puts the playhead where the take had it at
      // that step, playing on only if the replay is.
      if (clamped >= 0) windows.holdAt(actions[clamped]!.t, isPlaying())
      if (isPlaying()) {
        scheduleNext()
      } else {
        closeBatch()
      }
    },
    stop() {
      target.settleGlide?.()
      setIsPlaying(false)
      setIsFinished(false)
      clearTimer()
      closeBatch()
      endReplayState(true)
    },
    stepIndex,
    currentAction: () => (actionPublished() ? actions[stepIndex()] : undefined),
    isPlaying,
    isFinished,
    lastError,
    skipped,
    viewerGlideSwitches: glideLease.viewer,
    total: actions.length,
  }
}
