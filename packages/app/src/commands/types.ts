/**
 * The command system's types: `FlameCommand`, what every registered command
 * declares, and `CommandContext`, the workspace surface a command runs
 * against (document, history, timeline, recorder, export and the rest), plus
 * the director and arena state shapes that context carries.
 */

import type { Accessor, Setter } from 'solid-js'
import type { v2f } from 'typegpu/data'
import type { BundledTrack } from '@/arcade/bundledTracks'
import type { GlideDriver, GlideQualityPreference } from '@/flame/glide/types'
import type { AudioMapping, AudioWiringSnapshot, } from '@/flame/schema/audioWiring'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { TimelineSnapshot } from '@/flame/schema/timeline'
import type { FlameSchool, GroundedFlameStats } from '@/flame/stats'
import type { RecordedSession, TransformColorSnapshot } from '@/recorder/schema'
import type { SonificationSnapshot } from '@/recorder/sonificationState'
import type { SessionRecordingStartResult } from '@/recorder/startResult'
import type { SeatId } from '@/seats/seatId'
import type { HistorySetter } from '@/utils/createStoreHistory'
import type { ExportQueueState } from '@/utils/exportQueueState'
import type { NormalizedAnimationRender, NormalizedImageRender, } from '@/utils/exportRequests'
import type { TimelineTrack } from '@/utils/timeline'
import type { UndoTarget } from '@/utils/undoRouting'

/** What a keyframe can hold. Mirrors the timeline's own union. */
type KeyframeValue =
  number | string | [number, number, number] | [number, number, number, number]
export interface DirectorCandidate {
  flame: FlameDescriptor
  fitness?: number
  rationale?: string
  reaction?: 'like' | 'dislike' | null
  tags?: string[]
}

export interface DirectorState {
  /** Keys this session's taste ratings; see RatedCandidate.sessionId. */
  sessionId?: string | undefined
  generation: number
  steeringPrompt?: string
  candidates: DirectorCandidate[]
  lastFeedback?: {
    selectedIndex?: number
    candidates: Array<{
      index: number
      reaction: 'like' | 'dislike' | null
      tags: string[]
      rationale?: string
    }>
  }
}

export interface ArenaFighterStats {
  name?: string
  type?: string
  school?: FlameSchool
  powerLevel?: number
  flame?: FlameDescriptor
  groundedStats?: GroundedFlameStats
  metrics?: {
    complexity?: number
    chaosLevel?: number
    symmetryScore?: number
    energyIntensity?: number
  }
}

export interface CommandContext {
  /**
   * Which seat this context edits. Absent means the workspace's own seat,
   * which is every context that existed before duels: the recorder routes a
   * command's action to `recorderStream(seatId ?? DEFAULT_SEAT)`, so a
   * sandbox or a test that never sets it keeps recording where it always did.
   */
  seatId?: SeatId
  /**
   * Live-dispatch boundary invoked before an in-app command mutates any
   * subsystem. The workspace uses it to hand an in-flight timed replay back
   * to the user even for commands that touch only timeline/audio/view state.
   * Replay dispatch deliberately bypasses this hook.
   */
  beforeCommand?: () => void
  flameDescriptor: Accessor<FlameDescriptor>
  setFlameDescriptor: HistorySetter<FlameDescriptor>
  /** Editor-only palette provenance serialized beside replay snapshots. */
  paletteRestoreColors?: Accessor<TransformColorSnapshot>
  /** Runs a write that replaces the whole flame. The editor empties its
   *  palette stash with it, in the same undo step. A replay leaves it out:
   *  the take's own steps say what the stash holds. */
  withNewFlame?: (description: string, write: () => void) => void
  /** Runs a write that sets the flame several times as one undo step. The
   *  editor has it; in the other worlds each write stands by itself. */
  asOneEdit?: (description: string, write: () => void) => void
  blendFlame: Accessor<FlameDescriptor | undefined>
  setBlendFlame: (flame: FlameDescriptor | undefined) => void
  blendWeight: Accessor<number>
  setBlendWeight: (weight: number) => void
  pixelRatio: Accessor<number>
  setPixelRatio: Setter<number>
  zoom: Accessor<number>
  setZoom: Setter<number>
  position: Accessor<v2f>
  setPosition: Setter<v2f>
  sidebar: {
    open: Accessor<boolean>
    setOpen: Setter<boolean>
  }
  director?: {
    open: Accessor<boolean>
    setOpen: Setter<boolean>
    state: Accessor<DirectorState | null>
    setState: Setter<DirectorState | null>
    selectCandidate: (index: number) => void
  }
  /**
   * Flame Clash Arena HUD. Optional for the same reason as `director?`:
   * sandboxes (the Home portal, the replay video renderer, tests) have no
   * arena, and a required member there is a lie paid for with `as any`.
   */
  arena?: {
    open: Accessor<boolean>
    setOpen: Setter<boolean>
    player1Stats: Accessor<ArenaFighterStats | null>
    setPlayer1Stats: Setter<ArenaFighterStats | null>
    player2Stats: Accessor<ArenaFighterStats | null>
    setPlayer2Stats: Setter<ArenaFighterStats | null>
    selectFighter?: (player: 1 | 2) => void
    commentary?: Accessor<string | null>
    setCommentary?: (text: string | null) => void
    eventBanner?: Accessor<string | null>
    setEventBanner?: (event: string | null) => void
    stance?: Accessor<string>
    setStance?: (stance: string) => void
    startClash?: (options?: {
      stance?: string
      rounds?: number
    }) => Promise<unknown>
    gameState?: Accessor<'idle' | 'clashing' | 'results'>
  }
  timeline: {
    tracks: Accessor<TimelineTrack[]>
    setTracks: Setter<TimelineTrack[]>
    animationEnabled: Accessor<boolean>
    setAnimationEnabled: Setter<boolean>
    duration: Accessor<number>
    setDuration: (duration: number, coalesceId?: string) => void
    currentFrame: Accessor<number>
    setCurrentFrame: Setter<number>
    /** Detach a held timeline frame when a replayed camera edit takes over. */
    setPreviewHeld?: Setter<boolean>
    play: () => void
    /**
     * Stop wall-clock playback. Optional as a group member for the same reason
     * as `timeline.edit`: a sandbox has no transport. `timeline.playFor`
     * refuses to start rather than start playback it cannot stop.
     */
    pause?: () => void
    isPlaying?: () => boolean
    setLoop: (loop: boolean) => void
    setFps: (fps: number, coalesceId?: string) => void
    setAutoFps?: (enabled: boolean) => void
    setTimeScale?: (scale: number, coalesceId?: string) => void
    addKeyframe: (
      path: string,
      frame: number,
      value: KeyframeValue,
      easing?: string,
      interp?: string,
    ) => void
    /**
     * The rest of the keyframe verbs. Optional as a group because sandboxed
     * contexts (the Home portal, tests) build a minimal timeline stub, and a
     * required member there would be a lie — a command guards on presence
     * rather than crashing a preview.
     */
    edit?: {
      removeKeyframe: (path: string, frame: number) => void
      setKeyframeValue: (
        path: string,
        frame: number,
        value: KeyframeValue,
        easing?: string,
        interp?: string,
      ) => void
      setKeyframeInterp: (path: string, frame: number, interp: string) => void
      moveKeyframe: (path: string, from: number, to: number) => void
      /** Move without opening another timeline undo entry. Curve dragging
       *  opens its entry at pointer-down and then uses this for each retime. */
      relocateKeyframe?: (path: string, from: number, to: number) => void
      addKeyframeValuesAtFrame?: (
        writes: readonly (readonly [string, KeyframeValue])[],
        frame: number,
        options?: { coalesce?: boolean },
      ) => void
      removeTrack: (path: string) => void
      clearTracks: () => void
      setLoopMode: (mode: 'off' | 'seamless' | 'cycle') => void
      setAutoKeyframe: (on: boolean) => void
      /** Whole timeline in and out — how a session snapshots its starting
       *  animation and how a replay restores it. */
      snapshot: () => TimelineSnapshot
      load: (data: TimelineSnapshot) => void
    }
  }
  /**
   * Audio-reactive wiring. Optional for the same reason as `timeline.edit`.
   * The audio BUFFER is deliberately absent: it cannot be recorded into a
   * session. Commands see only the serializable wiring and a yes/no resource
   * authorization supplied by the workspace.
   */
  audio?: {
    snapshot: () => AudioWiringSnapshot
    /**
     * Resource authorization is deliberately supplied by the workspace: the
     * command layer can serialize wiring and a file identity, but it cannot
     * inspect an AudioBuffer or acquire microphone permission. Replayed
     * wiring may become enabled only when this confirms that the matching
     * file (or an already-authorized live analyzer) exists here.
     */
    canEnable: (required: AudioWiringSnapshot) => boolean
    setMapping: (mapping: AudioMapping) => void
    setEnabled: (enabled: boolean) => void
    setSource: (source: 'file' | 'mic') => void
    /**
     * Fetch, decode and adopt a bundled track as the file source, exactly as
     * loading a file in the audio panel does. Optional because replay and
     * export contexts have no audio resources to load into.
     */
    loadBundledTrack?: (track: BundledTrack) => Promise<void>
  }
  /**
   * Reproducible Sonification-panel state. AudioContext/device lifetime and
   * the keep-playing preference stay in the workspace, outside session data.
   */
  sonification?: {
    snapshot: () => SonificationSnapshot
    setConfig: (config: SonificationSnapshot['config']) => void
    setEnabled: (enabled: boolean) => void
  }
  /**
   * Viewport and render-pipeline switches — the things in the actions toolbar
   * that change what you see without touching the document. They are not part
   * of the flame, so nothing else records them.
   */
  view?: {
    setQualityPreset: (key: string) => void
    setAdaptiveFilter: (on: boolean) => void
    setStochasticFilter: (on: boolean) => void
    setFlyMode: (on: boolean) => void
    setShowTimeline: (shown: boolean) => void
    /** Optional so sandboxes need not provide it; a caller that cannot read
     *  the current value simply issues the command unconditionally. */
    showTimeline?: () => boolean
  }
  modal: {
    open: (name: string) => void
  }
  /** Chronological undo/redo across flame history + timeline (the undo
   *  router — see utils/undoRouting.ts). Optional: sandboxed contexts (the
   *  Home portal, tests) have no undo systems, and `history.undo`/
   *  `history.redo` are no-ops there. The peeks report what undo/redo WOULD
   *  apply, which is how the session recorder decides whether the operation
   *  is replayable from its log. */
  history?: {
    undo: () => void
    redo: () => void
    peekUndoTarget?: () => UndoTarget | undefined
    peekRedoTarget?: () => UndoTarget | undefined
  }
  /**
   * The session recorder as the workspace exposes it to tools.
   *
   * Optional for the same reason as `timeline.edit`: sandboxes (the Home
   * portal, tests) have no recorder. `start` captures exactly the
   * timeline/audio/sonification/view extras the recorder dock does, so an
   * agent-started take records the same side state as a human-started one.
   */
  recorder?: {
    isRecording: () => boolean
    /** `now` lets a duel start both seats on one time origin. */
    start: (now?: number) => SessionRecordingStartResult
    stop: () => RecordedSession | undefined
    cancel: () => void
    save: (session: RecordedSession, name: string) => Promise<void>
    openReplay: (session: RecordedSession) => void
    actionCount: () => number
  }
  /**
   * Background export as a script drives it, with no modal in the way.
   *
   * The commands validate the caller's options; everything else an export job
   * needs — the palette in force, the blend flame, the timeline's tracks and
   * config, the recorded session to embed — is ambient workspace state that
   * only the workspace can supply, which is why this is a seam rather than a
   * direct `enqueue*Job` call from the command. Optional as a group like
   * `recorder?`: sandboxes have no export host, and `export.render*` reports
   * that instead of pretending to queue.
   */
  exportJobs?: {
    /** The export queue as it stands, for a script that polls it. */
    queueState: () => ExportQueueState
    /** Queue an offscreen PNG render of the current flame. */
    renderImage: (request: NormalizedImageRender) => void
    /**
     * Queue an offscreen animation render of the current flame and timeline.
     * An omitted frame range resolves to the one the export modal would have
     * offered (see `resolveExportFrameRange`).
     */
    renderAnimation: (request: NormalizedAnimationRender) => void
  }
  /** Arcade hub and pilot affordances the tools may drive. */
  arcade?: {
    openHub: (mode?: 'teach' | 'cinema' | 'duel' | 'beats') => void
    closeHub: () => void
    toast: (text: string) => void
    qualityPreset: () => string
  }
  /** Says a sentence as the agent. `arcade_status` reports the last one. */
  narrate?: (text: string) => void
  /** The log this world's commands are recorded in, for a command that puts
   *  what it left behind in place of what it was asked to do. */
  log?: {
    isUndoTargetWithinRecording: (target: UndoTarget | undefined) => boolean
    /** `onlyIf`: only when the step being recorded is this command. */
    replaceCurrentRecordedAction: (
      id: string,
      args: readonly unknown[],
      label?: string,
      onlyIf?: string,
    ) => void
    recordBesideCurrentAction?: (
      where: 'before' | 'after',
      id: string,
      args: readonly unknown[],
      label?: string,
    ) => void
    reportUnreplayable: (reason: string) => void
  }
  /** The Glide switches a Glide step flips. */
  glideSwitches?: {
    setEnabled: (enabled: boolean) => void
    setQuality: (quality: GlideQualityPreference) => void
  }
  /** What animates `glide.toFlame`. Without it the step lands in one move. */
  glideRuntime?: () => GlideDriver | undefined
}

/** Where a command that glides itself keeps its glide's duration. */
export type SelfGlide = {
  /** The duration the args name, or `undefined` when they name none. */
  durationMs: (args: readonly unknown[]) => number | undefined
  /** The args, naming `durationMs` in place of any duration they named. */
  withDurationMs: (args: readonly unknown[], durationMs: number) => unknown[]
}

export type ReplayArgsValidator = (
  args: readonly unknown[],
) => string | undefined

export interface FlameCommand {
  id: string
  label: string
  description: string
  /** False for wall-clock/device transport that cannot be serialized. */
  recordable?: boolean
  /**
   * False for a step only a recording writes: a session may replay it, but
   * `execute_command` refuses it live. `timeline.setPlaying` is the case — as
   * a step it runs between two recorded moments and ends where the take
   * ended, but a script calling it would start playback nothing stops, which
   * is why `timeline.play` is refused and `timeline.playFor` exists.
   */
  agentCallable?: boolean
  /**
   * False when a command must never be accepted from an untrusted session.
   * Every other command is still denied unless it declares
   * `validateReplayArgs` or the registry owns an explicit safe signature for
   * its id.
   */
  replayable?: boolean
  /**
   * This command changes nothing a replay reproduces: not the document, the
   * timeline, the audio wiring or the view a take's snapshot holds. The
   * export commands are the case: two open the export dialog, two queue a
   * background render of a snapshot, and one reads the queue; the two Glide
   * switches only choose how later changes appear. None detaches the latest
   * recorded steps from their document or is, to a paused replay, the viewer
   * taking over; one also `recordable: false` is no step a take missed. All
   * other commands are conservatively treated as replay-state changes.
   */
  preservesFinishedSession?: boolean
  /** A switch that shapes only LATER changes (the two Glide switches). A live
   *  run skips `beforeCommand`, so a playing replay plays on at the new
   *  setting, and `execute_command` lets a glide in flight finish. Any other
   *  live command, the export ones included, hands a playing replay back. */
  presentationSwitch?: true
  /**
   * This command animates its own change through the glide runtime
   * (`glide.toFlame`), whatever the Glide switch says.
   *
   * A caller that glides the changes it runs (`execute_command` with Glide on
   * or `glideMs`, a replay with its Glide switch on) must not glide this one
   * again. It used to, and two glides of one change left the runtime with the
   * second, which settled on the flame the change started from (code audit
   * 2026-09-23, F1). Such a caller neither settles nor glides around this
   * command: it passes the duration it would have used down through the
   * command's own arguments, and only where they name none, so the command's
   * glide is the one glide and the take records its length.
   */
  glidesItself?: SelfGlide
  shortcut?: string
  /**
   * Resolve args to their canonical, replayable form BEFORE recording and
   * execution: positional transform/variation references become stable ids,
   * ids for to-be-created entities are minted here (never inside a store
   * setter — see createStoreHistory's single-execution contract), and random
   * commands pin a concrete seed. The returned array is what the session
   * recorder logs AND what `execute` receives, so a recorded action replays
   * the exact entities and randomness of the original run.
   */
  normalizeArgs?: (ctx: CommandContext, args: unknown[]) => unknown[]
  /**
   * Refuse THIS invocation before it is recorded or run, from its normalized
   * args: return a short reason, or undefined to go ahead. For a command whose
   * caller has to learn that nothing happened, such as wiring the schema
   * rejects; `executeCommand` then returns false. A refused command records no
   * step, so a take never holds a step that replays as nothing.
   */
  rejectArgs?: (ctx: CommandContext, args: unknown[]) => string | undefined
  /**
   * Validate untrusted session-file arguments before `normalizeArgs` runs.
   * This seam is intentionally separate from execution validation: a
   * normalizer may allocate ids or arrays, so hostile sizes must be rejected
   * before it gets control. Return a short reason, or undefined when valid.
   */
  validateReplayArgs?: ReplayArgsValidator
  /**
   * Identifies "the same control being set again" for value-setting commands,
   * computed from normalized args (e.g. the parameter path, or
   * transform+affine+coefficient). Repeats within one gesture fold into a
   * single recorded action carrying the final value, so a slider drag logs
   * one step rather than the hundred `onInput` events it fires. Leave unset
   * for commands whose repeats are each meaningful.
   */
  coalesceKey?: (args: unknown[]) => string | undefined
  /**
   * Merge a later invocation into the already-recorded gesture action.
   * Most setters simply keep the latest args. Stateful operations such as a
   * keyframe retime need to preserve the gesture's original source frame
   * while updating only its final destination.
   */
  coalesceArgs?: (
    existingArgs: readonly unknown[],
    nextArgs: readonly unknown[],
  ) => unknown[]
  /**
   * A label for THIS invocation, from its normalized args, used by the
   * recorder in place of the static `label`. Generic commands need it:
   * every render-setting edit would otherwise read "Set Render Setting" in a
   * replay step list, where "Set gamma" is the point.
   */
  describe?: (args: unknown[]) => string | undefined
  /**
   * Follow-cam hint for THIS invocation — what the replay should look at while
   * the step runs (see recorder/focus.ts for the grammar). Most commands need
   * nothing here: the central table in that module derives the hint from the
   * id and args. Declare it only when the args alone do not say what changed.
   */
  focus?: (args: unknown[]) => string | undefined
  execute: (ctx: CommandContext, ...args: unknown[]) => void
  /**
   * What the agent surface hands back as `result` after this command ran.
   *
   * Runs AFTER `execute`, on the normalized args, and is never recorded and
   * never replayed: a session file replays writes, and a read has none. It
   * exists for the commands that only queue work — a script that cannot see
   * its own export job has to guess when the file is ready, and guessing is
   * how a poller ends up collecting a half-encoded video. Must not throw and
   * must stay small: tool results are kept to about 1.5 KB of JSON.
   */
  report?: (ctx: CommandContext, ...args: unknown[]) => unknown
}
