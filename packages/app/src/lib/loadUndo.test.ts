// What one Undo of a whole-document load brings back, and what Redo puts back
// (lib/loadUndo.ts), on the app's real change history, timeline and undo
// router, with the load written the way MainWorkspace writes one.
import '@/commands/builtins'
import { createRoot, createSignal } from 'solid-js'
import { createStore } from 'solid-js/store'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { executeCommand } from '@/commands/registry'
import { examples } from '@/flame/examples'
import { recordSyntheticAction, reportDocumentWrite, stopSessionRecording, withRecordingSuppressed, } from '@/recorder/recorder'
import { runPaletteRestoreTransition } from '@/recorder/replayPaletteState'
import { deepClone } from '@/utils/clone'
import { createStoreHistory } from '@/utils/createStoreHistory'
import { createTimelineState, defaultConfig } from '@/utils/timeline'
import { createUndoRouter } from '@/utils/undoRouting'
import { createMockCommandContext } from '@/webmcp/testUtils'
import { createLoadUndo } from './loadUndo'
import type { CommandContext } from '@/commands/types'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { TimelineSnapshot } from '@/flame/schema/timeline'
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
  const timeline = createTimelineState()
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
   *  the flame and one of the timeline. */
  const load = (next: FlameDescriptor, animation: Animation) => {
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
  }

  const ctx: CommandContext = {
    ...createMockCommandContext(),
    flameDescriptor: () => flame,
    setFlameDescriptor: setFlame,
    paletteRestoreColors: restoreColors,
    timeline: {
      ...createMockCommandContext().timeline,
      tracks: timeline.tracks,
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
    snapshot,
    load,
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
