import { Show, useContext } from 'solid-js'
import { Cross } from '@/icons'
import { useKeyboardShortcuts } from '@/utils/useKeyboardShortcuts'
import { TopDialogContext, useDialogTitle } from './ModalContext'
import ui from './ModalTitleBar.module.css'
import type { ParentProps } from 'solid-js'

type ModalTitleBarProps = {
  onClose?: () => void
}

/**
 * Modal title bar which has a close button (if `onClose` provided) for light dismiss.
 * It also allows closing the modal using Esc key, while no other dialog is open over it.
 */
export function ModalTitleBar(props: ParentProps<ModalTitleBarProps>) {
  const isOnTop = useContext(TopDialogContext)
  const titleId = useDialogTitle()
  useKeyboardShortcuts({
    Escape: () => {
      if (props.onClose && isOnTop()) {
        props.onClose()
        return true
      }
    },
  })
  return (
    <h1 class={ui.bar}>
      <span id={titleId} class={ui.title}>
        {props.children}
      </span>
      <Show when={props.onClose} keyed>
        {(onClose) => (
          <button
            class={ui.closeButton}
            onClick={() => {
              onClose()
            }}
            aria-label="Close modal"
          >
            <Cross width="1rem" />
          </button>
        )}
      </Show>
    </h1>
  )
}
