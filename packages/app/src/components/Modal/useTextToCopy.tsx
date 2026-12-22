import { useContext } from 'solid-js'
import { ModalContext } from './ModalContext'
import { ModalTitleBar } from './ModalTitleBar'
import ui from './TextToCopy.module.css'

/**
 * Shows a text the clipboard refused, all of it and selected, to copy by
 * hand. Not in a browser prompt: Chrome cuts a prompt's text at 2,000
 * characters without a word, and a flame's JSON or full link is longer. Only
 * a page with no dialogs around it falls back to one.
 */
export function useTextToCopy() {
  const requestModal = useContext(ModalContext)
  return (title: string, text: string) => {
    if (!requestModal) {
      globalThis.prompt(title, text)
      return
    }
    void requestModal({
      class: ui.dialog,
      content: ({ respond }) => (
        <>
          <ModalTitleBar
            onClose={() => {
              respond()
            }}
          >
            {title}
          </ModalTitleBar>
          <textarea
            class={ui.text}
            aria-label={title}
            value={text}
            rows={8}
            readOnly
            autofocus
            onFocus={(e) => {
              e.currentTarget.select()
            }}
          />
        </>
      ),
    })
  }
}
