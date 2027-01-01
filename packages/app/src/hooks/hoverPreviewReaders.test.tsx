/**
 * Everything that reads the document while a tile in the partner gallery is
 * hovered, in one table: each of them gets the flame the user has, never the
 * partner under the pointer.
 *
 * MainWorkspace cannot mount in Vitest, so `makeWorkspace` wires the pieces
 * the way it does (galleryPreviewWiring.test.ts holds MainWorkspace to that).
 */
import '@/commands/builtins'
import { createRoot, createSignal } from 'solid-js'
import { createStore, unwrap } from 'solid-js/store'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { executeCommand } from '@/commands/registry'
import { createLazyShareLinkModal } from '@/components/WorkspaceModalsHost/lazyModals'
import { examples } from '@/flame/examples'
import { cancelSessionRecording, notePreviewStarted, reportDocumentWrite, startSessionRecording, stopSessionRecording, } from '@/recorder/recorder'
import { createSeatCommandContext } from '@/seats/seat'
import { setAutosaveRecents } from '@/utils/autosaveSettings'
import { deepClone } from '@/utils/clone'
import { createStoreHistory } from '@/utils/createStoreHistory'
import { loadRecentFlamesForRewrite } from '@/utils/recentFlames'
import { createTimelineState } from '@/utils/timeline'
import { useWorkspaceAutosave } from './useWorkspaceAutosave'
import { BREED_PREVIEW_DELAY_MS, useWorkspaceBlendPick, } from './useWorkspaceBlendPick'
import type { BlendIntent } from './useWorkspaceBlendPick'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

/** The document as the share dialog found it when it opened. */
const shared: FlameDescriptor[] = []

vi.mock('@/components/ShareLinkModal/ShareLinkModal', () => ({
  createShareLinkModal: (flame: FlameDescriptor) => ({
    showShareLinkModal: () => {
      shared.push(deepClone(unwrap(flame)))
      return Promise.resolve()
    },
  }),
}))

// The dialog's code is there, and there is no <Modal> here to wait in
// (lib/lazyWindow.test.tsx has both).
vi.mock('@/lib/lazyWindow', () => ({
  lazyWindow:
    <M, T>(_: string, load: () => Promise<M>, create: (module: M) => T) =>
    async () =>
      create(await load()),
  windowReady: () => () => Promise.resolve(true),
}))

function makeWorkspace(intent: () => BlendIntent) {
  let endPreview = () => {}
  const [flame, setFlame, history] = createStoreHistory(
    createStore(deepClone(examples.example1)),
    {
      journal: true,
      onEntryPushed: reportDocumentWrite,
      onPreviewStarted: notePreviewStarted,
      onBeforeDocumentWrite: () => {
        endPreview()
      },
      onBeforeTimeTravel: () => {
        endPreview()
      },
    },
  )
  const timeline = createTimelineState()
  const ctx = createSeatCommandContext({
    flame: () => flame,
    setFlame,
    timeline,
    history,
  })
  const blendPick = useWorkspaceBlendPick({
    flame: () => flame,
    execute: (id, ...args) => {
      executeCommand(id, ctx, ...args)
    },
    intent,
  })
  endPreview = blendPick.end
  const autosave = useWorkspaceAutosave({
    flameDescriptor: flame,
    getTracks: () => [],
    getConfig: () => undefined,
    agentDriving: () => false,
    showToast: () => 1,
    confirmOverwriteOldest: () => Promise.resolve(false),
    confirmDiscardUnsaved: () => Promise.resolve(false),
  })
  const { showShareLinkModal } = createLazyShareLinkModal(
    flame,
    () => [],
    () => ({}) as never,
    undefined,
    blendPick.end,
  )
  return {
    flame,
    setFlame,
    history,
    blendPick,
    autosave,
    showShareLinkModal,
  }
}

type Workspace = ReturnType<typeof makeWorkspace>

/** The one Recents entry, as stored. */
function stored(): FlameDescriptor {
  const entries = loadRecentFlamesForRewrite()
  expect(entries).toHaveLength(1)
  return entries[0]!.flame
}

/** Each reader, and the flame it got. */
const READERS: Record<
  string,
  (workspace: Workspace) => FlameDescriptor | Promise<FlameDescriptor>
> = {
  'the save when the tab closes': () => {
    window.dispatchEvent(new Event('pagehide'))
    return stored()
  },
  'the 30-second autosave': () => {
    vi.advanceTimersByTime(30_000)
    return stored()
  },
  'the save when the native app is paused': ({ autosave }) => {
    expect(autosave.saveOnPause().outcome).toBe('saved')
    return stored()
  },
  'the save before another flame opens': async ({ autosave }) => {
    expect(await autosave.prepareDocumentReplacement()).toBe(true)
    return stored()
  },
  'Save for Later': async ({ autosave }) => {
    await autosave.saveForLater()
    return stored()
  },
  'the share link': async ({ showShareLinkModal }) => {
    await showShareLinkModal()
    expect(shared).toHaveLength(1)
    return shared[0]!
  },
  'a take that starts': ({ flame }) => {
    startSessionRecording(deepClone(unwrap(flame)))
    const session = stopSessionRecording()
    expect(session).toBeDefined()
    return session!.initial
  },
  // The flame a scripted render copies, and the one a 2D/3D switch puts aside.
  'a plain copy of the document': ({ flame }) => deepClone(unwrap(flame)),
  'the document after an undo and a redo': ({ flame, history }) => {
    history.undo()
    history.redo()
    return deepClone(unwrap(flame))
  },
  'the document once the pointer has left': ({ flame, blendPick }) => {
    blendPick.preview(null)
    return deepClone(unwrap(flame))
  },
}

let dispose: (() => void) | undefined

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  setAutosaveRecents('on')
  shared.length = 0
})

afterEach(() => {
  cancelSessionRecording()
  dispose?.()
  dispose = undefined
  vi.useRealTimers()
  setAutosaveRecents('unset')
  localStorage.clear()
})

/** An edited flame, a hovered partner, and the flame as it was before the
 *  hover. */
function hovering(intent: BlendIntent) {
  return createRoot((disposeRoot) => {
    dispose = disposeRoot
    const [serving] = createSignal(intent)
    const workspace = makeWorkspace(serving)
    workspace.autosave.markLoadedBaseline()
    workspace.setFlame((draft) => {
      draft.metadata = { ...draft.metadata, name: 'Edited' }
      draft.renderSettings.exposure = 0.31
    }, 'Edit')
    const before = deepClone(unwrap(workspace.flame))
    workspace.blendPick.preview(deepClone(examples.example2))
    workspace.blendPick.name('Partner')
    vi.advanceTimersByTime(BREED_PREVIEW_DELAY_MS)
    // The hover is really on: without this the table passes on nothing.
    expect(workspace.blendPick.badge()).toBe('Partner')
    return { workspace, before }
  })
}

describe.each(['blend', 'morph', 'breed'] as const)(
  'a partner hovered for %s',
  (intent) => {
    it.each(Object.keys(READERS))('stays out of %s', async (reader) => {
      const { workspace, before } = hovering(intent)

      const read = await READERS[reader]!(workspace)

      expect(read).toEqual(before)
    })

    it('is not unsaved work, nor a step in the history', () => {
      const { workspace } = hovering(intent)
      workspace.blendPick.end()
      workspace.history.undo()
      workspace.autosave.markSavedBaseline()

      workspace.blendPick.preview(deepClone(examples.example2))
      vi.advanceTimersByTime(BREED_PREVIEW_DELAY_MS)

      expect(workspace.blendPick.badge()).toBe('Partner')
      expect(workspace.autosave.isFlameDirty()).toBe(false)
      expect(workspace.history.hasUndo()).toBe(false)
      expect(workspace.history.hasRedo()).toBe(true)
    })
  },
)
