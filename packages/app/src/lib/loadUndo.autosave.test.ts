// Where the flame an Undo of a load brings back is saved (lib/loadUndo.ts), on
// the app's real change history, timeline, undo router, autosave and pause
// save together, with the load written the way MainWorkspace writes one.
import { createRoot, createSignal } from 'solid-js'
import { createStore } from 'solid-js/store'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseFlameXml } from '@/flame/flameXml'
import { useWorkspaceAutosave } from '@/hooks/useWorkspaceAutosave'
import { deepClone } from '@/utils/clone'
import { createStoreHistory } from '@/utils/createStoreHistory'
import { clearRecentFlames, loadRecentFlames, MAX_RECENT_FLAMES, newRecentFlameId, upsertRecentFlame, } from '@/utils/recentFlames'
import { createTimelineState } from '@/utils/timeline'
import { createUndoRouter } from '@/utils/undoRouting'
import { replaceOpenDocument } from './documentLoad'
import { useLifecyclePorts } from './lifecycle'
import { createLoadUndo } from './loadUndo'
import { installPauseSave, reopenTarget, stopPauseSave } from './pauseSave'
import type { AudioMapping } from '@/flame/schema/audioWiring'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

// localStorage is not usable in this runtime (lib/pauseSave.test.ts), so
// Recents and the reopen pointer round-trip through an in-memory store.
// `refusing` is a store that takes no flame list.
const store = new Map<string, string>()
let refusing = false
vi.mock('@/utils/storage', () => ({
  safeGetItem: (key: string) => store.get(key) ?? null,
  safeSetItem: (key: string, value: string) => {
    if (refusing && key === 'chaos-master-recent-flames') return false
    store.set(key, value)
    return true
  },
  safeRemoveItem: (key: string) => {
    store.delete(key)
  },
}))

const parsed = parseFlameXml(`<?xml version="1.0" encoding="UTF-8"?>
<flame name="A" version="Apophysis 7X" size="800 600"
       center="0 0" scale="200" oversample="1" filter="0.5"
       quality="100" background="0 0 0" brightness="4" gamma="2.2">
  <xform weight="1" color="0" linear="1" coefs="1 0 0 1 0 0"/>
</flame>`)
const named = (name: string): FlameDescriptor => ({
  ...deepClone(parsed),
  metadata: { ...parsed.metadata, name },
})

const wiredTo = (param: 'vibrancy' | 'exposure'): AudioMapping => ({
  preset: 'custom',
  mappings: [
    {
      audioFeature: 'bass',
      target: { kind: 'renderSetting', param },
      sensitivity: 1,
      range: [0.5, 1.5],
    },
  ],
})

/** A fake platform, so the pause that fires is the one the app listens to. */
function fakePlatform() {
  const pauses = new Set<() => void>()
  useLifecyclePorts({
    onBackButton: () => () => undefined,
    onPause: (callback: () => void) => {
      pauses.add(callback)
      return () => pauses.delete(callback)
    },
    onResume: () => () => undefined,
    minimizeApp: () => Promise.resolve(),
  })
  return {
    pause: () => {
      pauses.forEach((callback) => {
        callback()
      })
    },
  }
}

/** The pieces a load and its Undo reach, wired as MainWorkspace wires them. */
function workspace(start: FlameDescriptor, startWiring?: AudioMapping) {
  const [flame, setFlame, history] = createStoreHistory(
    createStore<FlameDescriptor>(deepClone(start)),
    { journal: true },
  )
  const timeline = createTimelineState()
  const router = createUndoRouter(history, timeline)
  const [wiring, setWiring] = createSignal(startWiring)
  const [animationEnabled, setAnimationEnabled] = createSignal(false)
  const [showTimeline, setShowTimeline] = createSignal(false)
  /** The answer to "open anyway?" when the open flame could not be saved. */
  let openAnyway = false
  /** How many questions a load or a save asked. */
  let asked = 0
  const autosave = useWorkspaceAutosave({
    flameDescriptor: flame,
    getTracks: timeline.tracks,
    getConfig: timeline.config,
    getAudioMapping: wiring,
    agentDriving: () => false,
    showToast: () => 1,
    confirmOverwriteOldest: () => {
      asked += 1
      return Promise.resolve(false)
    },
    confirmDiscardUnsaved: () => {
      asked += 1
      return Promise.resolve(openAnyway)
    },
  })
  installPauseSave({ native: true, save: autosave.saveOnPause })
  autosave.markLoadedBaseline()
  const keepForUndo = createLoadUndo({
    timeline,
    animationEnabled,
    setAnimationEnabled,
    showTimeline,
    setShowTimeline,
    sessions: autosave.loadUndoSessions,
  })

  /** A load: the question, the flush, one undo step for the flame, then the
   *  incoming wiring and a fresh baseline. */
  const load = async (next: FlameDescriptor, nextWiring?: AudioMapping) => {
    if (!(await autosave.prepareDocumentReplacement())) return
    replaceOpenDocument({
      flushUnsaved: autosave.flushDirtyToRecents,
      replace: () => {
        const effects = keepForUndo()
        history.startPreview('Load flame')
        setFlame(() => deepClone(next), 'Load flame')
        history.commit(effects)
      },
    })
    if (nextWiring) setWiring(nextWiring)
    autosave.markLoadedBaseline()
  }
  /** An edit, as one undo step. */
  const rename = (name: string) => {
    setFlame((draft) => {
      draft.metadata = { ...draft.metadata, name }
    }, 'Rename')
  }
  return {
    autosave,
    load,
    rename,
    /** A change of the sound wiring, which no Undo touches. */
    tune: setWiring,
    undo: () => router.undoLast(),
    redo: () => router.redoLast(),
    asked: () => asked,
    answerOpenAnyway: (yes: boolean) => {
      openAnyway = yes
    },
  }
}

/** What Recents holds, by flame name, with each entry's wiring. */
const shelf = () =>
  loadRecentFlames().map((entry) => ({
    id: entry.id,
    name: entry.flame.metadata?.name,
    audio: entry.audio,
  }))

/** A workspace in a root of its own, taken down after the test. */
const disposers: Array<() => void> = []
const opened = (start: FlameDescriptor, startWiring?: AudioMapping) =>
  createRoot((dispose) => {
    disposers.push(dispose)
    return workspace(start, startWiring)
  })

/** Recents at its cap, with flames somebody kept. */
const fillShelf = () => {
  for (let i = loadRecentFlames().length; i < MAX_RECENT_FLAMES; i++) {
    upsertRecentFlame(newRecentFlameId(), named(`Kept ${i}`))
  }
}

afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose()
  refusing = false
  stopPauseSave()
  clearRecentFlames()
  store.clear()
})

describe('the flame an Undo of a load brings back', () => {
  it('saves into an entry of its own, and the entries before it stay as they were', async () => {
    const w = opened(named('A'), wiredTo('vibrancy'))
    w.rename('A, kept')
    expect(w.autosave.flushDirtyToRecents()).toBe('saved')
    await w.load(named('B'), wiredTo('exposure'))
    w.rename('B, kept')
    expect(w.autosave.flushDirtyToRecents()).toBe('saved')
    const before = shelf()

    w.undo() // the rename
    w.undo() // the load
    expect(w.autosave.flushDirtyToRecents()).toBe('saved')

    const after = shelf()
    expect(after).toHaveLength(3)
    // A's first entry still holds its own wiring, and B's entry is untouched.
    for (const entry of before) expect(after).toContainEqual(entry)
    const firstA = before.find((entry) => entry.name === 'A, kept')
    expect(firstA?.audio).toMatchObject(wiredTo('vibrancy'))
    // The new one is A on screen, with the wiring the Undo left there.
    const newA = after.find((entry) => !before.some((b) => b.id === entry.id))
    expect(newA?.name).toBe('A, kept')
  })

  it('is what the next launch reopens after a pause', async () => {
    const platform = fakePlatform()
    const w = opened(named('A'))
    await w.load(named('B'))
    w.rename('B, edited')
    platform.pause()
    expect(reopenTarget(true)?.flame.metadata?.name).toBe('B, edited')

    w.undo() // the rename
    w.undo() // the load
    platform.pause()

    expect(reopenTarget(true)?.flame.metadata?.name).toBe('A')
  })

  it('is saved again when it was dropped unsaved to open the other one', async () => {
    const w = opened(named('A'))
    w.rename('A, unsaved')
    refusing = true
    w.answerOpenAnyway(true)
    await w.load(named('B'))
    refusing = false
    expect(shelf()).toEqual([])

    w.undo() // the load

    expect(w.autosave.isFlameDirty()).toBe(true)
    expect(w.autosave.flushDirtyToRecents()).toBe('saved')
    expect(shelf().map((e) => e.name)).toEqual(['A, unsaved'])
  })

  it('owes nothing again once a Redo puts the load back: a full shelf keeps its flames', async () => {
    const w = opened(named('A'))
    await w.load(named('B'))
    fillShelf()
    const kept = shelf()

    w.undo() // the load
    w.redo()
    // The tab closes.
    window.dispatchEvent(new Event('pagehide'))

    expect(shelf()).toEqual(kept)
  })

  it('takes one entry over any number of crossings, a pause after each', async () => {
    const platform = fakePlatform()
    const w = opened(named('A'))
    await w.load(named('B'))

    for (let i = 0; i < 5; i++) {
      w.undo() // the load
      platform.pause()
      w.redo()
      platform.pause()
    }

    expect(shelf().map((entry) => entry.name)).toEqual(['A'])
  })

  it('leaves nothing to ask about after an Undo and a Redo of the load', async () => {
    const w = opened(named('A'))
    await w.load(named('B'))
    refusing = true

    w.undo() // the load
    w.redo()
    await w.load(named('C'))

    expect(w.asked()).toBe(0)
  })

  it('leaves the wiring tuned on the loaded flame to be saved after a Redo', async () => {
    const w = opened(named('A'))
    await w.load(named('B'), wiredTo('exposure'))
    w.tune(wiredTo('vibrancy'))
    w.undo() // the load: the wiring is no undo step
    w.redo()
    expect(w.autosave.flushDirtyToRecents()).toBe('saved')
    expect(shelf()).toMatchObject([{ name: 'B', audio: wiredTo('vibrancy') }])

    // Saved now, so another round owes nothing.
    w.undo()
    w.redo()
    expect(w.autosave.isFlameDirty()).toBe(false)

    // Tuned on the flame the Undo brought back, and on screen after the Redo.
    w.undo()
    w.tune(wiredTo('exposure'))
    w.redo()
    expect(w.autosave.isFlameDirty()).toBe(true)
  })

  it('is not what the next launch reopens once a Redo has put the load back', async () => {
    const platform = fakePlatform()
    const w = opened(named('A'))
    await w.load(named('B'))
    w.undo() // the load
    platform.pause()
    expect(reopenTarget(true)?.flame.metadata?.name).toBe('A')

    w.redo()
    platform.pause()

    expect(reopenTarget(true)).toBeUndefined()
  })
})
