// Pins what the custom variation's share dialog says about its copy: it
// copies the link as it opens, says "copied" only once the clipboard took it,
// and a refused copy selects the link instead, with no prompt for a copy
// nobody tapped for.
import { cleanup, fireEvent, render, screen, waitFor, } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Modal } from '../Modal/Modal'
import { createShareVariationLinkModal } from './ShareVariationModal'
import type { CustomVariationDef } from '@/flame/variations/custom'

const def: CustomVariationDef = {
  id: 'custom_abc123',
  name: 'Swirl',
  wgsl: 'let r = length(pos);\nreturn pos;',
  createdAt: 1,
  updatedAt: 2,
}

function Host(props: { onReady: (show: () => void) => void }) {
  const { showShareVariationLinkModal } = createShareVariationLinkModal()
  props.onReady(() => void showShareVariationLinkModal(def))
  return null
}

function openShare() {
  let show: (() => void) | undefined
  render(() => (
    <Modal>
      <Host
        onReady={(fn) => {
          show = fn
        }}
      />
    </Modal>
  ))
  show?.()
}

const linkBox = () => screen.findByDisplayValue<HTMLTextAreaElement>(/\?cv=/)
const settle = () => new Promise((r) => setTimeout(r, 30))

let writes: string[]
let prompt: ReturnType<typeof vi.fn>

/** Sets the clipboard on the page's own navigator, or takes it away. */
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

beforeEach(() => {
  writes = []
  prompt = vi.fn(() => null)
  vi.stubGlobal('prompt', prompt)
})

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(globalThis.navigator, 'clipboard')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the variation share dialog', () => {
  it('claims no copy the browser refused, and selects the link', async () => {
    clipboard((text) => {
      writes.push(text)
      return Promise.reject(new DOMException('denied', 'NotAllowedError'))
    })
    openShare()
    const box = await linkBox()
    await waitFor(() => {
      expect(writes).toEqual([box.value])
    })
    await settle()
    expect(screen.queryByText(/Copied/)).toBeNull()
    expect([box.selectionStart, box.selectionEnd]).toEqual([
      0,
      box.value.length,
    ])
    expect(prompt).not.toHaveBeenCalled()
    // A tap on Copy link is refused too: the link is on screen, so it is
    // selected rather than put in a prompt.
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }))
    await settle()
    expect(prompt).not.toHaveBeenCalled()
    expect(screen.queryByText(/Copied/)).toBeNull()
  })

  it('claims nothing where the browser has no clipboard', async () => {
    clipboard(undefined)
    openShare()
    const box = await linkBox()
    await settle()
    expect(screen.queryByText(/Copied/)).toBeNull()
    expect([box.selectionStart, box.selectionEnd]).toEqual([
      0,
      box.value.length,
    ])
  })

  it('says copied once the clipboard took the link', async () => {
    clipboard((text) => {
      writes.push(text)
      return Promise.resolve()
    })
    openShare()
    const box = await linkBox()
    expect(await screen.findByText('Copied to clipboard!')).toBeTruthy()
    expect(writes).toEqual([box.value])
  })
})
