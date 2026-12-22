// A question with two answers, in a modal: title bar, text, buttons.
import { Button } from '../Button/Button'
import styles from './ConfirmDialog.module.css'
import { ModalTitleBar } from './ModalTitleBar'
import type { ParentProps } from 'solid-js'

type Answer = { label: string; run: () => void }

type ConfirmDialogProps = {
  title: string
  /** The close button and Escape: the answer that changes nothing. */
  onClose: () => void
  other: Answer
  /** The highlighted answer, on the trailing side. */
  main: Answer
  /** `main` deletes something for good. */
  danger?: boolean
}

export function ConfirmDialog(props: ParentProps<ConfirmDialogProps>) {
  return (
    <>
      <ModalTitleBar onClose={props.onClose}>{props.title}</ModalTitleBar>
      <div class={styles.body}>
        {props.children}
        <div class={styles.answers}>
          <Button
            onClick={() => {
              props.other.run()
            }}
          >
            {props.other.label}
          </Button>
          <Button
            style={{
              'background-color': props.danger ? '#ef4444' : '#4f46e5',
              color: 'white',
            }}
            onClick={() => {
              props.main.run()
            }}
          >
            {props.main.label}
          </Button>
        </div>
      </div>
    </>
  )
}
