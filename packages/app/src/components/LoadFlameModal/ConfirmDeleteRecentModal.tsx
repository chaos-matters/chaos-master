import { createSignal } from 'solid-js'
import { persistentSignal } from '@/utils/persistentSignal'
import { ConfirmDialog } from '../Modal/ConfirmDialog'

export const [dontAskDeleteRecent, setDontAskDeleteRecent] = persistentSignal(
  'delete-recent-flame-dont-ask',
  false,
)

type ConfirmDeleteRecentModalProps = {
  respond: (confirmed: boolean) => void
}

export function ConfirmDeleteRecentModal(props: ConfirmDeleteRecentModalProps) {
  const [dontAsk, setDontAsk] = createSignal(dontAskDeleteRecent())

  function handleConfirm() {
    if (dontAsk()) {
      setDontAskDeleteRecent(true)
    }
    props.respond(true)
  }

  function handleCancel() {
    props.respond(false)
  }

  return (
    <ConfirmDialog
      title="Delete Recent Flame"
      onClose={handleCancel}
      other={{ label: 'Cancel', run: handleCancel }}
      main={{ label: 'Delete', run: handleConfirm }}
      danger
    >
      <p>Are you sure you want to delete this recent flame?</p>
      <label
        style={{
          display: 'flex',
          'align-items': 'center',
          gap: 'var(--space-2)',
          cursor: 'pointer',
          'font-size': '0.9rem',
        }}
      >
        <input
          type="checkbox"
          checked={dontAsk()}
          onChange={(e) => setDontAsk(e.target.checked)}
        />
        Don't ask me again
      </label>
    </ConfirmDialog>
  )
}
