// A dialog is announced by its title: the title bar's, or the heading of a
// window that draws its own.
import { cleanup, render, screen } from '@solidjs/testing-library'
import { onMount } from 'solid-js'
import { afterEach, describe, expect, it } from 'vitest'
import { Modal } from './Modal'
import { useDialogTitle, useRequestModal } from './ModalContext'
import { ModalTitleBar } from './ModalTitleBar'
import type { JSX } from 'solid-js'

function open(content: () => JSX.Element) {
  const Host = () => {
    const requestModal = useRequestModal()
    onMount(() => void requestModal({ content }))
    return null
  }
  render(() => (
    <Modal>
      <Host />
    </Modal>
  ))
}

afterEach(cleanup)

describe('the name of a dialog', () => {
  it('is the text of its title bar, without the close button', () => {
    open(() => <ModalTitleBar onClose={() => {}}>Flame Diff</ModalTitleBar>)
    expect(screen.getByRole('dialog', { name: 'Flame Diff' })).toBeTruthy()
  })

  it('is its own heading, where it has no title bar', () => {
    const Content = () => {
      const titleId = useDialogTitle()
      return <h1 id={titleId}>Benchmark</h1>
    }
    open(() => <Content />)
    expect(screen.getByRole('dialog', { name: 'Benchmark' })).toBeTruthy()
  })
})
