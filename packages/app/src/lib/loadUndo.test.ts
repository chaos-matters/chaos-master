// What one Undo of a whole-document load brings back, and what Redo puts back
// (lib/loadUndo.ts), on the app's real change history, timeline and undo
// router, with the load written the way MainWorkspace writes one.
import '@/commands/builtins'
import { createEffect, createRoot, createSignal } from 'solid-js'
import { createStore } from 'solid-js/store'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { executeCommand } from '@/commands/registry'
import { examples } from '@/flame/examples'
import { createPlayheadPacer } from '@/recorder/playWindowPace'
import { recordSyntheticAction, reportDocumentWrite, startSessionRecording, stopSessionRecording, withRecordingSuppressed, } from '@/recorder/recorder'
import { replaySessionInstant } from '@/recorder/replay'
import { runPaletteRestoreTransition } from '@/recorder/replayPaletteState'
import { createReplayVideoDriver, createReplayVideoSchedule, replayStateAtFrame, } from '@/recorder/replayVideo'
import { DEFAULT_SEAT } from '@/seats/seatId'
import { deepClone } from '@/utils/clone'
import { createStoreHistory } from '@/utils/createStoreHistory'
import { createTimelineState, defaultConfig } from '@/utils/timeline'
import { createUndoRouter } from '@/utils/undoRouting'
import { createMockCommandContext } from '@/webmcp/testUtils'
import { resolveInitialFlame } from './initialFlame'
import { createLoadUndo } from './loadUndo'
import type { CommandContext } from '@/commands/types'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { TimelineSnapshot } from '@/flame/schema/timeline'
import type { RecordedSession } from '@/recorder/schema'
import type { TimelineConfig, TimelineTrack } from '@/utils/timeline'

type Animation = { tracks: TimelineTrack[]; config: Partial<TimelineConfig> }

const track = (path: string, to: number): TimelineTrack => ({
  parameterPath: path,
  keyframes: [
    { frame: 0, value: 0 },
    { frame: 60, value: to },
  ],
})
const animatedA: Animation = {
  tracks: [track('palettePhase', 1)],
  config: { fps: 24, endFrame: 61, loop: false },
}
const animatedB: Animation = {
  tracks: [track('renderSettings.exposure', 2), track('palettePhase', 0.5)],
  config: { fps: 60, endFrame: 240, loop: true },
}
// A plain flame: no tracks, and the default timeline (MainWorkspace hands
// every plain load `defaultTimelineConfig()`).
const still: Animation = { tracks: [], config: defaultConfig() }

const flameA = deepClone(examples.example1)
const flameB = deepClone(examples.example2)
const flameC = deepClone(examples.example3)

/**
 * A workspace with the pieces a load touches: the flame history (journaled,
 * reporting to the recorder like MainWorkspace's), the timeline, the router
 * Undo and Redo go through, the palette's stash, the two view switches, and
 * a count of the unsaved sessions the autosave was asked to start.
 */
function workspace(start: FlameDescriptor, opening: Animation) {
  const [flame, setFlame, history] = createStoreHistory(
    createStore<FlameDescriptor>(deepClone(start)),
    { journal: true, onEntryPushed: reportDocumentWrite },
  )
  const timeline = createTimelineState({ seatId: DEFAULT_SEAT })
  const router = createUndoRouter(history, timeline)
  const [restoreColors, setRestoreColors] = createSignal<
    Record<string, { x: number; y: number }>
  >({})
  const [animationEnabled, setAnimationEnabled] = createSignal(false)
  const [showTimeline, setShowTimeline] = createSignal(false)
  /** Each crossing's session: the entry an Undo saves into, or 'loaded'. */
  const sessions: string[] = []
  const keepForUndo = createLoadUndo({
    timeline,
    animationEnabled,
    setAnimationEnabled,
    showTimeline,
    setShowTimeline,
    sessions: {
      startUnsaved: (id) => {
        const entry = id ?? `entry ${sessions.length + 1}`
        sessions.push(entry)
        return { entry, left: { owes: false, wiring: undefined } }
      },
      startLoaded: () => {
        sessions.push('loaded')
      },
    },
  })

  /** The animation as its loaded-animation effect puts it on screen. */
  const applyAnimation = (animation: Animation) => {
    const animated = animation.tracks.length > 0
    if (!animated) timeline.pause()
    timeline.loadTracks(animation.tracks)
    setAnimationEnabled(animated)
    setShowTimeline(animated)
    timeline.setConfig({
      ...timeline.config(),
      ...(animated ? { loop: true } : {}),
      ...animation.config,
    })
    if (animated) {
      timeline.goToFrame(0)
      timeline.play()
    }
  }

  const snapshot = (): TimelineSnapshot => ({
    config: deepClone(timeline.config()),
    currentFrame: timeline.currentFrame(),
    animationEnabled: animationEnabled(),
    tracks: deepClone(timeline.tracks()),
  })

  /** A load from the gallery: one history entry for the flame, the stash
   *  emptied with it, then the incoming animation; recorded as one load of
   *  the flame, one of the timeline and the timeline shown or hidden. */
  const load = (next: FlameDescriptor, animation: Animation) => {
    const shown = showTimeline()
    withRecordingSuppressed(() => {
      runPaletteRestoreTransition(
        history,
        restoreColors(),
        {},
        setRestoreColors,
        'Load flame',
        () => {
          setFlame(() => deepClone(next), 'Load flame')
        },
        keepForUndo(),
      )
      applyAnimation(animation)
    })
    recordSyntheticAction('flame.load', [deepClone(next), 'Load flame', {}])
    recordSyntheticAction('timeline.loadTimeline', [snapshot()])
    if (showTimeline() !== shown) {
      recordSyntheticAction('view.setShowTimeline', [showTimeline()])
    }
  }

  /** A hand-off from Home or the welcome grid, as MainWorkspace runs one:
   *  no undo step for the flame the workspace opened on, while nothing else
   *  has been written over it. */
  const handOff = (
    next: FlameDescriptor,
    animation: Animation,
    isOpenedOn: (incoming: unknown) => boolean,
  ) => {
    withRecordingSuppressed(() => {
      const outgoing = keepForUndo()
      timeline.pause()
      timeline.loadTracks([])
      timeline.setConfig(defaultConfig())
      if (history.hasUndo() || !isOpenedOn(next)) {
        runPaletteRestoreTransition(
          history,
          restoreColors(),
          {},
          setRestoreColors,
          'Load Home flame',
          () => {
            setFlame(() => deepClone(next), 'Load Home flame')
          },
          outgoing,
        )
      }
      applyAnimation(animation)
    })
  }

  /** A share link resolving, as MainWorkspace's effect on the link runs:
   *  the flame written as a load unless the workspace opened on it, then
   *  the link's tracks loaded and played, or a timeline of its own. */
  const openLink = (
    next: FlameDescriptor,
    animation: Animation,
    isOpenedOn: (incoming: unknown) => boolean,
  ) => {
    const arrivedLate = !isOpenedOn(next)
    if (arrivedLate) {
      runPaletteRestoreTransition(
        history,
        restoreColors(),
        {},
        setRestoreColors,
        'Open shared flame',
        () => {
          setFlame(() => deepClone(next), 'Open shared flame')
        },
        keepForUndo(),
      )
    }
    if (animation.tracks.length > 0) {
      timeline.loadTracks(animation.tracks)
      setAnimationEnabled(true)
      timeline.setConfig({ ...timeline.config(), ...animation.config })
      timeline.goToFrame(0)
      timeline.play()
    } else if (arrivedLate) {
      applyAnimation({ tracks: [], config: defaultConfig() })
    }
  }

  const ctx: CommandContext = {
    ...createMockCommandContext(),
    flameDescriptor: () => flame,
    setFlameDescriptor: setFlame,
    paletteRestoreColors: restoreColors,
    timeline: {
      ...createMockCommandContext().timeline,
      tracks: timeline.tracks,
      setCurrentFrame: timeline.setCurrentFrame,
      play: timeline.play,
      pause: timeline.pause,
      isPlaying: timeline.isPlaying,
      edit: {
        snapshot,
        load: (data: TimelineSnapshot) => {
          timeline.loadTracks(data.tracks)
          timeline.setConfig(data.config)
          if (data.currentFrame !== undefined) {
            timeline.setCurrentFrame(data.currentFrame)
          }
          if (data.animationEnabled !== undefined) {
            setAnimationEnabled(data.animationEnabled)
          }
        },
      } as unknown as NonNullable<CommandContext['timeline']['edit']>,
    },
    view: {
      setQualityPreset: () => undefined,
      setAdaptiveFilter: () => undefined,
      setStochasticFilter: () => undefined,
      setFlyMode: () => undefined,
      setShowTimeline,
      showTimeline,
    },
    history: {
      undo: router.undoLast,
      redo: router.redoLast,
      peekUndoTarget: router.peekUndoTarget,
      peekRedoTarget: router.peekRedoTarget,
    },
  }

  applyAnimation(opening)
  timeline.pause()

  return {
    flame,
    setFlame,
    history,
    timeline,
    router,
    animationEnabled,
    showTimeline,
    sessions: () => sessions,
    handOff,
    snapshot,
    load,
    openLink,
    keepForUndo,
    ctx,
    undo: () => {
      executeCommand('history.undo', ctx)
    },
    redo: () => {
      executeCommand('history.redo', ctx)
    },
  }
}

/** The animation a workspace shows, in the terms a person would check. */
const animationOf = (w: ReturnType<typeof workspace>) => ({
  tracks: w.timeline.tracks().map((t) => t.parameterPath),
  fps: w.timeline.config().fps,
  endFrame: w.timeline.config().endFrame,
  loop: w.timeline.config().loop,
  enabled: w.animationEnabled(),
  shown: w.showTimeline(),
})

/** The same, for an animation as it opened. */
const asOpened = (animation: Animation) => ({
  tracks: animation.tracks.map((t) => t.parameterPath),
  fps: animation.config.fps ?? 30,
  endFrame: animation.config.endFrame ?? 90,
  loop: animation.config.loop ?? true,
  enabled: animation.tracks.length > 0,
  shown: animation.tracks.length > 0,
})

const transformsOf = (w: ReturnType<typeof workspace>) =>
  deepClone(w.flame).transforms

/** A workspace in a root of its own, taken down after the test. */
const disposers: Array<() => void> = []
const opened = (start: FlameDescriptor, opening: Animation) =>
  createRoot((dispose) => {
    disposers.push(dispose)
    return workspace(start, opening)
  })

afterEach(() => {
  stopSessionRecording()
  vi.restoreAllMocks()
  for (const dispose of disposers.splice(0)) dispose()
})

describe('a hand-off of the flame the workspace opened on', () => {
  it('writes no undo step: there is nothing to go back to', () => {
    const welcome = deepClone(flameB)
    const initial = resolveInitialFlame({ welcome })
    const w = opened(initial.flame, still)
    w.handOff(welcome, animatedB, initial.isOpenedOn)

    expect(animationOf(w)).toEqual(asOpened(animatedB))
    expect(w.router.canUndo()).toBe(false)
  })

  it('is a load after a link the workspace was ready for too, written before it', () => {
    // Both ready at the mount: the workspace opens on the tapped flame, the
    // link's effect writes its own, and the hand-off goes on after its await.
    const welcome = deepClone(flameA)
    const link = deepClone(flameB)
    const initial = resolveInitialFlame({ welcome, query: link })
    const w = opened(initial.flame, still)
    w.openLink(link, animatedB, initial.isOpenedOn)
    w.handOff(welcome, animatedA, initial.isOpenedOn)

    expect(transformsOf(w)).toEqual(flameA.transforms)
    expect(animationOf(w)).toEqual(asOpened(animatedA))
    w.undo()
    expect(transformsOf(w)).toEqual(flameB.transforms)
  })

  it('is a load when it arrives after the workspace opened on its own', () => {
    const initial = resolveInitialFlame({})
    const w = opened(flameA, animatedA)
    w.handOff(deepClone(flameB), animatedB, initial.isOpenedOn)

    w.undo()
    expect(transformsOf(w)).toEqual(flameA.transforms)
    expect(animationOf(w)).toEqual(asOpened(animatedA))
  })
})

describe('a shared link', () => {
  it('writes no undo step when the workspace opened on it', () => {
    const link = deepClone(flameB)
    const initial = resolveInitialFlame({ query: link })
    const w = opened(initial.flame, still)
    w.openLink(link, animatedB, initial.isOpenedOn)

    expect(animationOf(w).tracks).toEqual(asOpened(animatedB).tracks)
    expect(w.router.canUndo()).toBe(false)
  })

  it('arriving after the mount, is undone back to the starter flame and its timeline', () => {
    const initial = resolveInitialFlame({})
    const w = opened(flameA, still)
    w.openLink(deepClone(flameB), animatedB, initial.isOpenedOn)
    expect(w.timeline.isPlaying()).toBe(true)

    w.undo()

    expect(transformsOf(w)).toEqual(flameA.transforms)
    expect(animationOf(w)).toEqual(asOpened(still))
    expect(w.timeline.isPlaying()).toBe(false)
  })

  it('does not tie an effect that writes a load, as the link does, to the timeline', () => {
    const w = opened(flameA, animatedA)
    let runs = 0
    createRoot((dispose) => {
      disposers.push(dispose)
      createEffect(() => {
        runs += 1
        w.keepForUndo()
      })
    })
    w.timeline.goToFrame(9)
    w.timeline.addKeyframe('renderSettings.gamma', 30, 2, 'linear')
    expect(runs).toBe(1)
  })

  it('without an animation, arriving after the mount, clears a timeline started meanwhile', () => {
    const initial = resolveInitialFlame({})
    const w = opened(flameA, still)
    w.timeline.addKeyframe('renderSettings.gamma', 30, 2, 'linear')
    w.openLink(deepClone(flameB), still, initial.isOpenedOn)
    expect(animationOf(w).tracks).toEqual([])

    w.undo()
    expect(transformsOf(w)).toEqual(flameA.transforms)
    expect(animationOf(w).tracks).toEqual(['renderSettings.gamma'])
  })
})

describe('one Undo of a load', () => {
  it('brings back the flame and the animation the load left behind', () => {
    const w = opened(flameA, animatedA)
    w.load(flameB, still)
    expect(animationOf(w)).toEqual(asOpened(still))

    w.undo()

    expect(transformsOf(w)).toEqual(flameA.transforms)
    expect(animationOf(w)).toEqual(asOpened(animatedA))
    expect(w.timeline.isPlaying()).toBe(false)
    // The flame that came back saves into a Recents entry of its own.
    expect(w.sessions()).toEqual(['entry 1'])
  })

  it('stops a playing animation on the frame it brings back', () => {
    const w = opened(flameA, animatedA)
    w.timeline.goToFrame(7)
    w.load(flameB, animatedB)
    expect(w.timeline.isPlaying()).toBe(true)

    w.undo()

    expect(animationOf(w)).toEqual(asOpened(animatedA))
    expect(w.timeline.isPlaying()).toBe(false)
    expect(w.timeline.previewHeld()).toBe(false)
    expect(w.timeline.currentFrame()).toBe(7)
  })

  it('leaves no Redo of the load once the flame that came back is edited', () => {
    // A Redo of the load and then an Undo would otherwise put the outgoing
    // flame's tracks on the loaded one, or the loaded flame's keyframe step
    // on the outgoing one.
    const w = opened(flameA, animatedA)
    w.load(flameB, animatedB)
    w.timeline.addKeyframe('renderSettings.gamma', 30, 2, 'linear')
    w.undo() // the keyframe
    w.undo() // the load
    expect(w.history.hasRedo()).toBe(true)
    expect(w.timeline.hasTimelineRedo()).toBe(true)

    executeCommand('flame.setRenderSetting', w.ctx, 'exposure', 3)

    expect(w.history.hasRedo()).toBe(false)
    expect(w.timeline.hasTimelineRedo()).toBe(false)
    expect(w.router.canRedo()).toBe(false)
  })

  it('leaves no Redo of the load once its timeline is edited', () => {
    const w = opened(flameA, animatedA)
    w.load(flameB, animatedB)
    w.timeline.addKeyframe('renderSettings.gamma', 30, 2, 'linear')
    w.undo() // the keyframe
    w.undo() // the load

    w.timeline.addKeyframe('palettePhase', 30, 0.5, 'linear')

    expect(w.history.hasRedo()).toBe(false)
    expect(w.timeline.hasTimelineRedo()).toBe(false)
    expect(w.router.canRedo()).toBe(false)
    expect(animationOf(w).tracks).toEqual(['palettePhase'])
  })

  it('is undone by Redo, back to the loaded flame and its own timeline', () => {
    createRoot((dispose) => {
      const w = workspace(flameA, animatedA)
      w.load(flameB, animatedB)
      w.timeline.pause()
      w.timeline.goToFrame(12)

      w.undo()
      w.redo()

      expect(transformsOf(w)).toEqual(flameB.transforms)
      expect(animationOf(w)).toEqual(asOpened(animatedB))
      expect(w.timeline.currentFrame()).toBe(12)
      // The Redo is the load again, clean.
      expect(w.sessions()).toEqual(['entry 1', 'loaded'])

      // And back again: the swap holds on every crossing.
      w.undo()
      expect(animationOf(w)).toEqual(asOpened(animatedA))
      // Into the entry this step gave it the first time.
      expect(w.sessions()).toEqual(['entry 1', 'loaded', 'entry 1'])
      dispose()
    })
  })

  it('comes after the edits made since the load, which Undo takes back first', () => {
    createRoot((dispose) => {
      const w = workspace(flameA, animatedA)
      w.load(flameB, animatedB)
      const exposure = w.flame.renderSettings.exposure
      executeCommand('flame.setRenderSetting', w.ctx, 'exposure', 3)
      w.timeline.addKeyframe('renderSettings.gamma', 30, 2, 'linear')
      executeCommand('flame.setRenderSetting', w.ctx, 'vibrancy', 0.25)
      const edited = animationOf(w)
      expect(edited.tracks).toContain('renderSettings.gamma')

      w.undo() // vibrancy
      w.undo() // the keyframe
      expect(w.flame.renderSettings.exposure).toBe(3)
      expect(animationOf(w)).toEqual(asOpened(animatedB))
      w.undo() // exposure
      expect(w.flame.renderSettings.exposure).toBe(exposure)
      expect(transformsOf(w)).toEqual(flameB.transforms)
      w.undo() // the load
      expect(transformsOf(w)).toEqual(flameA.transforms)
      expect(animationOf(w)).toEqual(asOpened(animatedA))

      // Redo goes forward in the same order, and the keyframe made on the
      // loaded flame comes back with it.
      w.redo()
      w.redo()
      w.redo()
      expect(animationOf(w)).toEqual(edited)
      w.redo()
      expect(w.flame.renderSettings.vibrancy).toBe(0.25)
      expect(w.router.canRedo()).toBe(false)
      dispose()
    })
  })

  it('takes two loads back one at a time', () => {
    createRoot((dispose) => {
      const w = workspace(flameA, animatedA)
      w.load(flameB, animatedB)
      w.load(flameC, still)

      w.undo()
      expect(transformsOf(w)).toEqual(flameB.transforms)
      expect(animationOf(w)).toEqual(asOpened(animatedB))

      w.undo()
      expect(transformsOf(w)).toEqual(flameA.transforms)
      expect(animationOf(w)).toEqual(asOpened(animatedA))
      expect(w.sessions()).toEqual(['entry 1', 'entry 2'])
      dispose()
    })
  })

  it("leaves the outgoing flame's own timeline steps from before the load behind", () => {
    // They were cleared when the load happened, so an old flame's tracks can
    // never land on another flame, and they stay gone. The flame steps from
    // before the load are still there.
    createRoot((dispose) => {
      const w = workspace(flameA, animatedA)
      executeCommand('flame.setRenderSetting', w.ctx, 'exposure', 3)
      w.timeline.addKeyframe('renderSettings.gamma', 30, 2, 'linear')
      const before = animationOf(w)
      w.load(flameB, still)

      w.undo()
      expect(animationOf(w)).toEqual(before)
      expect(w.timeline.hasTimelineUndo()).toBe(false)

      w.undo()
      expect(w.flame.renderSettings.exposure).toBe(
        flameA.renderSettings.exposure,
      )
      expect(animationOf(w)).toEqual(before)
      expect(w.router.canUndo()).toBe(false)
      dispose()
    })
  })

  it('follows a gesture that was still open, which lands as its own step first', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    createRoot((dispose) => {
      const w = workspace(flameA, animatedA)
      w.history.startPreview('Drag exposure')
      w.setFlame((draft) => {
        draft.renderSettings.exposure = 3
      })
      w.load(flameB, still)

      w.undo()
      expect(w.flame.renderSettings.exposure).toBe(3)
      expect(animationOf(w)).toEqual(asOpened(animatedA))
      w.undo()
      expect(w.flame.renderSettings.exposure).toBe(
        flameA.renderSettings.exposure,
      )
      dispose()
    })
  })
})

/** Replays a take into a workspace that opened on `start`. */
function replay(
  session: RecordedSession,
  start: FlameDescriptor,
  opening: Animation,
) {
  const r = workspace(start, opening)
  const ok = replaySessionInstant(session, {
    loadInitial: (flame) => {
      r.history.replace(flame, 'Replay: initial state')
    },
    execute: (id, args) => {
      executeCommand(id, r.ctx, ...args)
    },
  })
  return { ok, r }
}

describe('a take with a load, its Undo and its Redo', () => {
  it('replays to the flame and the timeline the take ended on', () => {
    createRoot((dispose) => {
      const w = workspace(flameA, animatedA)
      startSessionRecording(w.flame)
      w.load(flameB, still)
      w.undo()
      const afterUndo = stopSessionRecording()
      // The load hid the timeline; the Undo shows it again, after the step
      // that puts the flame and the timeline back.
      expect(afterUndo?.actions.map(({ id }) => id)).toEqual([
        'flame.load',
        'timeline.loadTimeline',
        'view.setShowTimeline',
        'recorder.restoreWorkspaceSnapshot',
        'view.setShowTimeline',
      ])

      const undone = replay(afterUndo!, flameA, still)
      expect(undone.ok).toBe(true)
      expect(deepClone(undone.r.flame)).toEqual(deepClone(w.flame))
      expect(undone.r.snapshot()).toEqual(w.snapshot())
      expect(undone.r.showTimeline()).toBe(true)
      dispose()
    })
  })

  it('replays the Redo too, in a take that starts after the load', () => {
    createRoot((dispose) => {
      const w = workspace(flameA, animatedA)
      w.load(flameB, animatedB)
      w.timeline.pause()
      startSessionRecording(w.flame)
      w.undo()
      w.redo()
      const session = stopSessionRecording()
      expect(session?.actions.map(({ id }) => id)).toEqual([
        'recorder.restoreWorkspaceSnapshot',
        'recorder.restoreWorkspaceSnapshot',
      ])

      const replayed = replay(session!, flameB, still)
      expect(replayed.ok).toBe(true)
      expect(deepClone(replayed.r.flame)).toEqual(deepClone(w.flame))
      expect(replayed.r.snapshot()).toEqual(w.snapshot())
      dispose()
    })
  })

  it('paces a take with Play and then the Undo of a load the way it played', async () => {
    // A take's clock, so the window is two seconds long.
    let now = 0
    vi.spyOn(globalThis.performance, 'now').mockImplementation(() => now)
    const w = opened(flameA, animatedA)
    w.load(flameB, animatedB)
    w.timeline.pause()
    startSessionRecording(w.flame, { timeline: w.snapshot() })
    now = 1000
    w.timeline.togglePlay()
    for (let frame = 0; frame < 40; frame++) w.timeline.advanceFrame()
    now = 3000
    w.undo()
    // Anything the Undo leaves for after its command has run by now.
    await Promise.resolve()
    const session = stopSessionRecording()!
    expect(w.timeline.isPlaying()).toBe(false)

    // The pace both replays and the video export follow: 40 frames over the
    // two seconds the take played them in.
    const pacer = createPlayheadPacer(session.actions)
    const { config } = animatedB
    pacer.afterStep(0, 0, {
      fps: config.fps ?? 30,
      timeScale: 1,
      startFrame: 0,
      endFrame: config.endFrame ?? 90,
      loop: config.loop ?? true,
    })
    const loop = { startFrame: 0, endFrame: 240, loop: true }
    expect(
      [1000, 1500, 2000, 2500, 3000].map((t) => pacer.frameAt(t, loop)),
    ).toEqual([0, 10, 20, 30, 40])

    // The video export walks the window frame by frame onto the Pause frame.
    const schedule = createReplayVideoSchedule(session, 1, 24, 0, 0)
    const driver = createReplayVideoDriver(session)
    const playheads: number[] = []
    for (
      let frame = schedule.actionFrames[0]!;
      frame < schedule.actionFrames[1]!;
      frame++
    ) {
      const at = replayStateAtFrame(schedule, frame)
      const shown = driver.advanceTo(at.actionIndex, at.glideT, at.takeMs)
      playheads.push(shown.playhead ?? -1)
    }
    expect(playheads[0]).toBe(0)
    expect(playheads.at(-1)).toBeGreaterThanOrEqual(38)
    expect(Math.max(...playheads)).toBeLessThanOrEqual(40)
    expect(new Set(playheads).size).toBeGreaterThan(30)

    // Because the Pause comes before the step that moves the playhead, on the
    // frame the playback reached and with the frames it advanced.
    expect(session.actions.map(({ id }) => id)).toEqual([
      'timeline.setPlaying',
      'timeline.setPlaying',
      'recorder.restoreWorkspaceSnapshot',
    ])
    expect(session.actions[1]!.args).toEqual([false, 40, 40])

    const replayed = replay(session, flameB, animatedB)
    expect(replayed.ok).toBe(true)
    expect(replayed.r.timeline.isPlaying()).toBe(false)
    expect(replayed.r.snapshot()).toEqual(w.snapshot())
  })

  it('replays the timeline an Undo shows again when the load moved nothing else', () => {
    createRoot((dispose) => {
      // Two flames without an animation: the Undo moves no track, no setting
      // and no frame, and only shows the timeline the load hid.
      const w = workspace(flameA, still)
      w.ctx.view!.setShowTimeline(true)
      startSessionRecording(w.flame)
      w.load(flameB, still)
      w.undo()
      const session = stopSessionRecording()
      expect(session?.actions.map(({ id }) => id).slice(-2)).toEqual([
        'flame.load',
        'view.setShowTimeline',
      ])

      // The replay starts hidden: the load's own step hides it either way.
      const undone = replay(session!, flameA, still)
      expect(undone.ok).toBe(true)
      expect(undone.r.showTimeline()).toBe(true)
      dispose()
    })
  })

  it('records an ordinary flame Undo as the flame it leaves, as before', () => {
    createRoot((dispose) => {
      const w = workspace(flameA, animatedA)
      startSessionRecording(w.flame)
      executeCommand('flame.setRenderSetting', w.ctx, 'exposure', 3)
      w.undo()
      const session = stopSessionRecording()
      expect(session?.actions.map(({ id }) => id)).toEqual([
        'flame.setRenderSetting',
        'flame.load',
      ])
      dispose()
    })
  })

  it('still replays an older take, which recorded the Undo as a flame alone', () => {
    // Before the Undo of a load brought the animation back, the take carried
    // that Undo as a `flame.load`; it replays to what it recorded.
    createRoot((dispose) => {
      const older = {
        version: 1,
        initial: deepClone(flameA),
        actions: [
          {
            t: 0,
            id: 'flame.load',
            args: [deepClone(flameB), 'Load flame', {}],
          },
          { t: 1, id: 'flame.load', args: [deepClone(flameA), 'Undo', {}] },
        ],
        unnamedWriteCount: 0,
      } as unknown as RecordedSession
      const replayed = replay(older, flameA, still)
      expect(replayed.ok).toBe(true)
      expect(transformsOf(replayed.r)).toEqual(flameA.transforms)
      dispose()
    })
  })
})
