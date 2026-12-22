/**
 * A main-canvas video export and the open document, with the real autosave
 * hook and the real history: nothing that reads the document while the
 * render runs (the interval autosave, the save of a closing tab, undo) may
 * see a frame of the video.
 */
import { createRoot } from 'solid-js'
import { createStore } from 'solid-js/store'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseFlameXml } from '@/flame/flameXml'
import { exportFrame, setAccumulatedPointCountGlobal, setCameraDuringExportEnabled, setQualityPointCountLimit, } from '@/flame/renderStats'
import { useWorkspaceAutosave } from '@/hooks/useWorkspaceAutosave'
import { createAnimationExport } from './animationExport'
import { setAutosaveRecents } from './autosaveSettings'
import { createStoreHistory } from './createStoreHistory'
import { clearRecentFlames, loadRecentFlamesForRewrite } from './recentFlames'
import { createTimelineState } from './timeline'
import type { AnimationExportConfig } from './animationExport'
import type { FlameDescriptor } from './timeline'

// localStorage is not usable in this runtime: Recents round-trips through an
// in-memory store, as in useWorkspaceAutosave.test.ts.
const store = new Map<string, string>()
vi.mock('@/utils/storage', () => ({
  safeGetItem: (key: string) => store.get(key) ?? null,
  safeSetItem: (key: string, value: string) => {
    store.set(key, value)
    return true
  },
  safeRemoveItem: (key: string) => {
    store.delete(key)
  },
}))

const encoder = {
  codec: 'avc1.640028',
  usedFallback: false,
  encodeFrame: vi.fn(() => Promise.resolve()),
  finalize: vi.fn(() =>
    Promise.resolve({
      blob: new Blob(['video']),
      mimeType: 'video/mp4',
      usedFallback: false,
    }),
  ),
  cancel: vi.fn(),
}
vi.mock('./videoEncoder', () => ({
  createVideoEncoder: () => Promise.resolve(encoder),
}))
vi.mock('./canvasSnapshot', () => ({
  snapshotCanvas: () => Promise.resolve({ close: () => undefined }),
}))

const parsed = parseFlameXml(`<?xml version="1.0" encoding="UTF-8"?>
<flame name="Open" version="Apophysis 7X" size="800 600"
       center="0 0" scale="200" oversample="1" filter="0.5"
       quality="100" background="0 0 0" brightness="4" gamma="2.2">
  <xform weight="1" color="0" linear="1" coefs="1 0 0 1 0 0"/>
</flame>`)
/** The flame as authored: exposure 0.25. The video's frames are at 3.33. */
const authored: FlameDescriptor = {
  ...parsed,
  renderSettings: { ...parsed.renderSettings, exposure: 0.25 },
}

const config: AnimationExportConfig = {
  quality: 4,
  width: 640,
  height: 360,
  fps: 30,
  frameStart: 10,
  frameEnd: 12,
  playCount: 1,
  codec: 'avc',
  embedMetadata: false,
  session: undefined,
  motionBlurSamples: 1,
}

type ExportImage = (
  canvas: HTMLCanvasElement,
  info?: { finalImageReady: boolean },
) => void

/**
 * The workspace as MainWorkspace wires it for this: one history over the
 * document, the autosave hook on it, and an export whose writer is the
 * history's silent one, with a keyframe at 3.33 on every frame it renders.
 */
function workspace() {
  const [document, set, history] = createStoreHistory(
    createStore<FlameDescriptor>(structuredClone(authored)),
  )
  const autosave = useWorkspaceAutosave({
    flameDescriptor: document,
    getTracks: () => [],
    getConfig: () => undefined,
    agentDriving: () => false,
    showToast: () => 1,
    confirmOverwriteOldest: () => Promise.resolve(false),
    confirmDiscardUnsaved: () => Promise.resolve(false),
  })
  autosave.markLoadedBaseline()
  // Unsaved work, so every save has something to store.
  set((draft) => {
    draft.metadata = { ...draft.metadata, name: 'Edited' }
  })
  const timeline = createTimelineState()
  timeline.addKeyframe('exposure', 10, 3.33)
  let exportImage: ExportImage | undefined
  const start = () =>
    createAnimationExport(
      config,
      { width: 640, height: 360 } as HTMLCanvasElement,
      timeline,
      document,
      history.setSilently,
      (callback) => {
        exportImage = callback
          ? (callback as unknown as () => ExportImage)()
          : undefined
      },
    )
  /** The renderer reports the frame done. */
  const finishFrame = () => {
    exportImage?.({} as HTMLCanvasElement, { finalImageReady: true })
  }
  return { document, set, history, start, finishFrame }
}

const stored = () => {
  const entries = loadRecentFlamesForRewrite()
  expect(entries).toHaveLength(1)
  return entries[0]!.flame
}

afterEach(() => {
  setCameraDuringExportEnabled(false)
  clearRecentFlames()
  store.clear()
  setAutosaveRecents('unset')
  setAccumulatedPointCountGlobal(0)
  setQualityPointCountLimit(() => () => 0)
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('autosave while a main-canvas video renders', () => {
  it('stores the flame as authored, never a frame of the video', async () => {
    vi.useFakeTimers()
    setAutosaveRecents('on')
    await createRoot(async (dispose) => {
      const w = workspace()
      const running = w.start()
      await vi.advanceTimersByTimeAsync(0)

      vi.advanceTimersByTime(30 * 60_000)

      expect(stored().metadata.name).toBe('Edited')
      expect(stored().renderSettings.exposure).toBe(0.25)
      running.cancel()
      w.finishFrame()
      await running.promise
      dispose()
    })
  })

  it('stores the flame as authored when the tab closes mid-render', async () => {
    await createRoot(async (dispose) => {
      const w = workspace()
      const running = w.start()
      await Promise.resolve()
      await new Promise((resolve) => setTimeout(resolve, 0))

      window.dispatchEvent(new Event('pagehide'))

      expect(stored().renderSettings.exposure).toBe(0.25)
      running.cancel()
      w.finishFrame()
      await running.promise
      dispose()
    })
  })
})

describe('undo after a main-canvas video export', () => {
  it('undoes the edit made while it rendered, to the flame as authored', async () => {
    await createRoot(async (dispose) => {
      const w = workspace()
      const running = w.start()
      await new Promise((resolve) => setTimeout(resolve, 0))
      setQualityPointCountLimit(() => () => 1000)
      setAccumulatedPointCountGlobal(1000)

      w.set((draft) => {
        draft.renderSettings.exposure = 1.5
      })
      for (let frame = 0; frame < 3; frame++) {
        w.finishFrame()
        await new Promise((resolve) => setTimeout(resolve, 0))
      }
      expect((await running.promise).size).toBeGreaterThan(0)

      // The edit stays, and one undo takes it back to what was authored.
      expect(w.document.renderSettings.exposure).toBe(1.5)
      w.history.undo()
      expect(w.document.renderSettings.exposure).toBe(0.25)
      dispose()
    })
  })
})

describe('a camera steered while a main-canvas video renders', () => {
  /** What the canvas shows, and the flame being rendered through it. */
  const shown = () => exportFrame()?.renderSettings

  it('moves the frame being rendered at once, and only its camera', async () => {
    // A pan reads the pointer back through the camera on the canvas and
    // takes the difference off the document's. With the canvas a frame
    // behind, every step of a drag took off the whole drag so far.
    setCameraDuringExportEnabled(true)
    await createRoot(async (dispose) => {
      const w = workspace()
      const running = w.start()
      await new Promise((resolve) => setTimeout(resolve, 0))
      const grabbed = shown()!.camera.position[0]
      for (const pointer of [0.1, 0.2, 0.3]) {
        const drag = shown()!.camera.position[0] + pointer - grabbed
        w.set((draft) => {
          const { position } = draft.renderSettings.camera
          draft.renderSettings.camera.position = [
            position[0] - drag,
            position[1],
          ]
        })
      }
      w.set((draft) => {
        draft.renderSettings.camera.zoom *= 2
        draft.renderSettings.camera3D.theta = 1.25
        draft.renderSettings.vibrancy = 0.123
      })

      expect(shown()?.camera.position[0]).toBeCloseTo(grabbed - 0.3, 12)
      expect(shown()?.camera.zoom).toBe(authored.renderSettings.camera.zoom * 2)
      expect(shown()?.camera3D.theta).toBe(1.25)
      expect(shown()?.exposure).toBe(3.33)
      expect(shown()?.vibrancy).toBe(authored.renderSettings.vibrancy)
      running.cancel()
      w.finishFrame()
      await running.promise
      dispose()
    })
  })

  it('brings no frame back to the canvas after a cancel', async () => {
    setCameraDuringExportEnabled(true)
    await createRoot(async (dispose) => {
      const w = workspace()
      const running = w.start()
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(shown()).toBeDefined()

      running.cancel()
      w.set((draft) => {
        draft.renderSettings.camera.zoom *= 2
      })

      expect(shown()).toBeUndefined()
      w.finishFrame()
      await running.promise
      dispose()
    })
  })
})
