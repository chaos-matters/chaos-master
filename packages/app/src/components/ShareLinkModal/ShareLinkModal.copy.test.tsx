// Pins what the share dialog says about its copy. "Copied" appears only after
// the clipboard took the link; a refused copy selects the link and claims
// nothing.
import { cleanup, fireEvent, render, screen, waitFor, } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '@/contexts/ToastContext'
import { examples } from '@/flame/examples'
import { Modal } from '../Modal/Modal'
import { createShareLinkModal } from './ShareLinkModal'
import type * as ShareLink from '@/utils/shareLink'
import type { TimelineConfig, TimelineTrack } from '@/utils/timeline'

type Pending = { encoded: string; resolve: (url: string) => void }

const net = vi.hoisted<{
  shortened: string[]
  cards: string[]
  /** When set, the next shorten request waits here instead of answering. */
  holdNext: boolean
  held: Pending[]
}>(() => ({ shortened: [], cards: [], holdNext: false, held: [] }))

vi.mock('@/utils/shareLink', async (importOriginal) => ({
  ...(await importOriginal<typeof ShareLink>()),
  shortenShareUrl: (encoded: string) => {
    net.shortened.push(encoded)
    const url = `https://short.test/?s=${net.shortened.length}`
    if (!net.holdNext) return Promise.resolve(url)
    net.holdNext = false
    return new Promise<string>((resolve) => {
      net.held.push({
        encoded,
        resolve: () => {
          resolve(url)
        },
      })
    })
  },
  uploadOgPreview: (opts: { encoded: string }) => {
    net.cards.push(opts.encoded)
    return Promise.resolve()
  },
}))

const config: TimelineConfig = {
  fps: 30,
  timeScale: 1,
  startFrame: 0,
  endFrame: 60,
  loop: true,
}
const tracks: TimelineTrack[] = [
  {
    parameterPath: 'renderSettings.exposure',
    keyframes: [
      { frame: 0, value: 0.2 },
      { frame: 60, value: 0.9 },
    ],
  },
]

function Host(props: { onReady: (show: () => void) => void }) {
  const { showShareLinkModal } = createShareLinkModal(
    examples.example1,
    () => tracks,
    () => config,
    () => Promise.resolve(new Blob(['card'], { type: 'image/png' })),
  )
  props.onReady(() => void showShareLinkModal())
  return null
}

function openShare() {
  let show: (() => void) | undefined
  render(() => (
    <ToastProvider>
      <Modal>
        <Host
          onReady={(fn) => {
            show = fn
          }}
        />
      </Modal>
    </ToastProvider>
  ))
  show?.()
}

const linkBox = () =>
  screen.findByDisplayValue<HTMLTextAreaElement>(/short\.test\/\?s=/)
const note = () => document.querySelector('dialog p')?.textContent ?? ''
/** Lets every pending promise and the effects they feed run. */
const settle = () => new Promise((r) => setTimeout(r, 30))

let writes: string[]
let prompt: ReturnType<typeof vi.fn>

/** Sets the clipboard on the page's own navigator, the one every module
 *  sees, or takes it away. */
function clipboard(writeText: ((text: string) => Promise<void>) | undefined) {
  if (writeText) {
    vi.spyOn(globalThis.navigator.clipboard, 'writeText').mockImplementation(
      writeText,
    )
  } else {
    Object.defineProperty(globalThis.navigator, 'clipboard', {
      value: undefined,
      configurable: true,
    })
  }
}
const refusing = (text: string) => {
  writes.push(text)
  return Promise.reject(
    new DOMException('Document is not focused.', 'NotAllowedError'),
  )
}
const working = (text: string) => {
  writes.push(text)
  return Promise.resolve()
}

beforeEach(() => {
  net.shortened.length = 0
  net.cards.length = 0
  net.held.length = 0
  net.holdNext = false
  writes = []
  prompt = vi.fn(() => null)
  vi.stubGlobal('prompt', prompt)
})

afterEach(() => {
  cleanup()
  // Back to the navigator's own clipboard, if a test took it away.
  Reflect.deleteProperty(globalThis.navigator, 'clipboard')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the share dialog says what the copy did', () => {
  it('claims no copy the browser refused, and selects the link instead', async () => {
    clipboard(refusing)
    openShare()
    const box = await linkBox()
    await waitFor(() => {
      expect(writes).toEqual([box.value])
    })
    await settle()
    expect(note()).not.toMatch(/copied/i)
    expect(note()).toMatch(/expires after 60 days/)
    expect(screen.queryByText(/Copied/)).toBeNull()
    expect([box.selectionStart, box.selectionEnd]).toEqual([
      0,
      box.value.length,
    ])
    // A copy the dialog made on its own opens no prompt.
    expect(prompt).not.toHaveBeenCalled()
  })

  it('claims nothing where the browser has no clipboard', async () => {
    clipboard(undefined)
    openShare()
    const box = await linkBox()
    await settle()
    expect(note()).not.toMatch(/copied/i)
    expect(note()).toMatch(/expires after 60 days/)
    expect(screen.queryByText(/Copied/)).toBeNull()
    expect([box.selectionStart, box.selectionEnd]).toEqual([
      0,
      box.value.length,
    ])
    expect(prompt).not.toHaveBeenCalled()
  })

  it('says the short link is copied once the clipboard took it', async () => {
    clipboard(working)
    openShare()
    const box = await linkBox()
    await waitFor(() => {
      expect(note()).toMatch(/^Short link copied\. It expires after 60 days/)
    })
    expect(writes).toEqual([box.value])
    expect(screen.getByText('Copied to clipboard!')).toBeTruthy()
  })

  it('hands Copy JSON over in a prompt when the clipboard refuses', async () => {
    clipboard(refusing)
    openShare()
    await linkBox()
    await settle()
    fireEvent.click(screen.getByRole('button', { name: 'Copy JSON' }))
    await waitFor(() => {
      expect(prompt).toHaveBeenCalledTimes(1)
    })
    const [, json] = prompt.mock.calls[0] as [string, string]
    expect(JSON.parse(json)).toHaveProperty('animation')
    expect(screen.queryByText(/Copied/)).toBeNull()
  })
})
