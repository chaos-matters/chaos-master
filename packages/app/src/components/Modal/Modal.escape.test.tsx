// Pins which dialog Escape closes when one is open over another: the one on
// top. Every title bar listens on the document, and the dialog beneath was
// there first, so it used to take the key and leave the top one standing.
import { cleanup, fireEvent, render } from '@solidjs/testing-library'
import { afterEach, describe, expect, it } from 'vitest'
import { Modal } from './Modal'
import { useRequestModal } from './ModalContext'
import { ModalTitleBar } from './ModalTitleBar'
import { useAlert } from './useAlert'
import type { RequestModalFn } from './ModalContext'

function mount() {
  let request!: RequestModalFn
  let alert!: ReturnType<typeof useAlert>
  const Host = () => {
    request = useRequestModal()
    alert = useAlert()
    return null
  }
  render(() => (
    <Modal>
      <Host />
    </Modal>
  ))
  const open = (title: string) =>
    void request({
      content: ({ respond }) => (
        <ModalTitleBar
          onClose={() => {
            respond()
          }}
        >
          {title}
        </ModalTitleBar>
      ),
    })
  return { open, alert }
}

const titles = () =>
  [...document.querySelectorAll('dialog h1')].map((h) => h.textContent)
/** Presses Escape and says whether the browser was left to act on it too. */
const escape = () => fireEvent.keyDown(document.body, { code: 'Escape' })

afterEach(cleanup)

describe('Escape with one dialog over another', () => {
  it('closes the top one, then the one beneath', () => {
    const { open } = mount()
    open('beneath')
    open('on top')
    expect(titles()).toEqual(['beneath', 'on top'])
    escape()
    expect(titles()).toEqual(['beneath'])
    escape()
    expect(titles()).toEqual([])
  })

  it('leaves the one beneath an alert alone', () => {
    const { open, alert } = mount()
    open('beneath')
    void alert('That file is not a flame')
    // An alert has no cross, so its Escape is the browser's own cancel.
    expect(escape()).toBe(true)
    expect(titles()).toEqual(['beneath', 'That file is not a flame'])
  })
})
