// Pins where a refused copy's text goes when it is on no screen yet: a dialog
// that holds all of it, selected. A browser prompt will not do, since Chrome
// cuts a prompt's text at 2,000 characters and says nothing.
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Modal } from './Modal'
import { useTextToCopy } from './useTextToCopy'

/** Longer than Chrome's prompt keeps. */
const LONG_TEXT = `{"flame":"${'x'.repeat(5000)}"}`

function mount(withDialogs: boolean) {
  const prompt = vi.fn(() => null)
  vi.stubGlobal('prompt', prompt)
  let show!: ReturnType<typeof useTextToCopy>
  const Host = () => {
    show = useTextToCopy()
    return null
  }
  render(() =>
    withDialogs ? (
      <Modal>
        <Host />
      </Modal>
    ) : (
      <Host />
    ),
  )
  show('Copy this JSON', LONG_TEXT)
  return { prompt }
}

const box = () =>
  screen.queryByRole<HTMLTextAreaElement>('textbox', { name: 'Copy this JSON' })

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('useTextToCopy', () => {
  it('shows all of the text, selected once it has the focus', () => {
    const { prompt } = mount(true)
    expect(box()?.value).toBe(LONG_TEXT)
    expect(box()?.readOnly).toBe(true)
    // The browser gives a dialog's `autofocus` element the focus as it opens.
    expect(box()?.autofocus).toBe(true)
    fireEvent.focus(box()!)
    expect([box()?.selectionStart, box()?.selectionEnd]).toEqual([
      0,
      LONG_TEXT.length,
    ])
    expect(prompt).not.toHaveBeenCalled()
  })

  it('goes away with its cross', () => {
    mount(true)
    fireEvent.click(screen.getByRole('button', { name: 'Close modal' }))
    expect(box()).toBeNull()
  })

  it('falls back to a prompt where the page has no dialogs', () => {
    const { prompt } = mount(false)
    expect(prompt).toHaveBeenCalledExactlyOnceWith('Copy this JSON', LONG_TEXT)
  })
})
