// Pins what the share dialog says about its copy, and how many short links
// and cards it asks for. "Copied" appears only after the clipboard took the
// link; a refused copy selects the link and claims nothing. One short link
// and one card per payload while the dialog is open, and an answer for a
// payload that is no longer current changes nothing on screen.
import { cleanup, fireEvent, render, screen, waitFor, } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '@/contexts/ToastContext'
import { examples } from '@/flame/examples'
import { decodeSharePayload } from '@/utils/jsonQueryParam'
import { Modal } from '../Modal/Modal'
import { createShareLinkModal } from './ShareLinkModal'
import type * as ShareLink from '@/utils/shareLink'
import type { TimelineConfig, TimelineTrack } from '@/utils/timeline'

type Pending = { encoded: string; resolve: (url: string) => void }

const net = vi.hoisted<{
  shortened: string[]
  cards: string[]
  /** Card uploads that will fail, counted down. */
  cardsToFail: number
  /** When set, the next shorten request waits here instead of answering. */
  holdNext: boolean
  held: Pending[]
}>(() => ({
  shortened: [],
  cards: [],
  cardsToFail: 0,
  holdNext: false,
  held: [],
}))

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
    return Promise.resolve(net.cardsToFail-- <= 0)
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

const card = () => new Blob(['card'], { type: 'image/png' })
/** What the workspace's canvas gives for a card, when it gives one. */
let captureCard: () => Promise<Blob | null>

function Host(props: { onReady: (show: () => void) => void }) {
  const { showShareLinkModal } = createShareLinkModal(
    examples.example1,
    () => tracks,
    () => config,
    () => captureCard(),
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
const animationBox = () =>
  screen.getByRole<HTMLInputElement>('checkbox', { name: 'Include Animation' })
/** Lets every pending promise and the effects they feed run. */
const settle = () => new Promise((r) => setTimeout(r, 30))

async function animated(encoded: string) {
  return (await decodeSharePayload(encoded)).animation !== undefined
}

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
  net.cardsToFail = 0
  captureCard = () => Promise.resolve(card())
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

  it('hands Copy JSON over, all of it, when the clipboard refuses', async () => {
    clipboard(refusing)
    openShare()
    await linkBox()
    await settle()
    fireEvent.click(screen.getByRole('button', { name: 'Copy JSON' }))
    const box = await screen.findByRole<HTMLTextAreaElement>('textbox', {
      name: 'Copy this JSON',
    })
    expect(box.value).toBe(writes.at(-1))
    expect(JSON.parse(box.value)).toHaveProperty('animation')
    expect(screen.queryByText(/Copied/)).toBeNull()
    // A prompt would do for a short link; Chrome cuts longer text in one.
    expect(prompt).not.toHaveBeenCalled()
  })
})

describe('the share dialog asks once per payload', () => {
  it('makes two short links and two cards over three toggles', async () => {
    clipboard(working)
    openShare()
    await linkBox()
    await settle()
    for (let i = 0; i < 3; i++) {
      fireEvent.click(animationBox())
      await settle()
    }
    expect(net.shortened).toHaveLength(2)
    expect(await animated(net.shortened[0]!)).toBe(true)
    expect(await animated(net.shortened[1]!)).toBe(false)
    expect(net.cards).toEqual(net.shortened)
    // The box is unticked after three toggles, and shows the link without
    // the animation, the one minted for the second payload.
    expect(animationBox().checked).toBe(false)
    expect((await linkBox()).value).toBe('https://short.test/?s=2')
  })

  it.each([
    [
      'the canvas had no picture to give',
      () => {
        captureCard = vi
          .fn<() => Promise<Blob | null>>()
          .mockResolvedValueOnce(null)
          .mockImplementation(() => Promise.resolve(card()))
        return { sentAtFirst: 0 }
      },
    ],
    [
      'the upload failed',
      () => {
        net.cardsToFail = 1
        return { sentAtFirst: 1 }
      },
    ],
  ])('tries a card again on a later toggle when %s', async (_, arrange) => {
    clipboard(working)
    const { sentAtFirst } = arrange()
    openShare()
    await linkBox()
    await settle()
    expect(net.cards).toHaveLength(sentAtFirst)
    fireEvent.click(animationBox())
    await settle()
    fireEvent.click(animationBox())
    await settle()
    expect(net.cards.slice(sentAtFirst)).toEqual([
      net.shortened[1],
      net.shortened[0],
    ])
    expect(net.shortened).toHaveLength(2)
  })

  // The canvas has room for one capture: a second one started over the first
  // takes its frame, and the first ends with nothing.
  it('takes one picture for all its cards, however quick the toggles', async () => {
    clipboard(working)
    let give!: (blob: Blob) => void
    const capture = vi.fn(
      () =>
        new Promise<Blob | null>((resolve) => {
          give = resolve
        }),
    )
    captureCard = capture
    openShare()
    await linkBox()
    fireEvent.click(animationBox())
    await settle()
    fireEvent.click(animationBox())
    await settle()
    give(card())
    await settle()
    expect(capture).toHaveBeenCalledOnce()
    expect(net.cards).toEqual(net.shortened)
    expect(net.cards).toHaveLength(2)
  })

  it('keeps the current link when an old answer lands late', async () => {
    clipboard(working)
    openShare()
    await linkBox()
    await settle()
    net.holdNext = true
    fireEvent.click(animationBox()) // off: its short link is held back
    await settle()
    fireEvent.click(animationBox()) // on again: the link from the open
    await settle()
    expect((await linkBox()).value).toBe('https://short.test/?s=1')

    net.held[0]!.resolve('')
    await settle()

    expect(animationBox().checked).toBe(true)
    expect((await linkBox()).value).toBe('https://short.test/?s=1')
    expect(net.shortened).toHaveLength(2)
    // The late answer is kept: turning the animation off again asks for
    // nothing new and shows it.
    fireEvent.click(animationBox())
    await settle()
    expect(net.shortened).toHaveLength(2)
    expect((await linkBox()).value).toBe('https://short.test/?s=2')
  })
})
