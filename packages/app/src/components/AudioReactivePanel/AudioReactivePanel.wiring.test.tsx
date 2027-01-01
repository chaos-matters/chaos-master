/**
 * The wiring editor opens over the whole window, wherever the audio panel
 * is. The panel lives in the desktop sidebar, which is a backdrop-filtered
 * box while it floats over the canvas as glass (App.module.css,
 * .sidebarGlass), and a fixed box inside one is held to it and clipped: the
 * editor opened as a strip the sidebar's size. So it renders from the body,
 * outside the panel.
 */
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi, } from 'vitest'
import { Modal } from '@/components/Modal/Modal'
import { AudioReactivePanel } from './AudioReactivePanel'
import type * as LazyWindow from '@/lib/lazyWindow'

/** Whether the editor's code comes. */
let codeComes = true
vi.mock('@/lib/lazyWindow', async (importOriginal) => {
  const actual = await importOriginal<typeof LazyWindow>()
  return {
    ...actual,
    windowReady: (title: string, load: () => Promise<unknown>) =>
      actual.windowReady(title, () =>
        codeComes ? load() : Promise.reject(new Error('gone')),
      ),
  }
})

// The test runner's own localStorage is not a working Storage, and the
// editor reads the view it was last left in from it.
const stored = new Map<string, string>()
const memoryStorage: Storage = {
  getItem: (key) => stored.get(key) ?? null,
  setItem: (key, value) => {
    stored.set(key, value)
  },
  removeItem: (key) => {
    stored.delete(key)
  },
  clear: () => {
    stored.clear()
  },
  key: (index) => [...stored.keys()][index] ?? null,
  get length() {
    return stored.size
  },
}

// The panel loads the editor lazily, as a chunk of its own. Loading it here
// first keeps its first transform out of findByTitle's one-second wait, which
// a full test run under load outlasted.
beforeAll(async () => {
  await import('../AudioWiringModal/AudioWiringModal')
})

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  stored.clear()
  codeComes = true
})

function mountPanel() {
  const noop = () => {}
  return render(() => (
    <Modal>
      <AudioReactivePanel
        onClose={noop}
        audioBuffer={() => undefined}
        trackName={() => undefined}
        onAudioChange={noop}
        audioMapping={() => ({ preset: 'custom', mappings: [] })}
        onMappingChange={noop}
        audioEnabled={() => false}
        onEnabledChange={noop}
        audioSource={() => 'file'}
        onSourceChange={noop}
        onLiveAnalyzerChange={noop}
        liveAnalyzer={() => undefined}
        playbackPaused={() => true}
        onPausedChange={noop}
        playbackTime={() => 0}
        onSeek={noop}
        fileAnalyzer={() => undefined}
        analysisProgress={() => null}
        keepPlayingWhenClosed={() => false}
        onKeepPlayingChange={noop}
        transforms={[]}
      />
    </Modal>
  ))
}

describe('the wiring editor', () => {
  it('opens from the body, not inside the panel', async () => {
    const { container } = mountPanel()

    fireEvent.click(screen.getByRole('button', { name: 'Open wiring editor' }))

    // The editor's own header, which loads with it.
    const editor = await screen.findByTitle(
      'Copy the current wiring to the clipboard as JSON',
    )
    expect(container.contains(editor)).toBe(false)
    expect(document.body.contains(editor)).toBe(true)
  })

  it('says so when its code does not come, and the panel stays', async () => {
    codeComes = false
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(null)))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mountPanel()
    const opener = screen.getByRole('button', { name: 'Open wiring editor' })

    fireEvent.click(opener)

    expect((await screen.findByRole('alert')).textContent).toContain(
      "couldn't load",
    )
    expect(screen.getByRole('dialog', { name: 'Audio Wiring' })).toBeTruthy()
    fireEvent.keyDown(document, { code: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByTitle(/Copy the current wiring/)).toBeNull()
    expect(opener.isConnected).toBe(true)
  })
})
