// The question before the editor is left for a page of its own while a person's take records.
import { Button } from '../Button/Button'
import { PAGE_NAME } from '../LoadFlameModal/ConfirmOverwriteRecentModal'
import { ModalTitleBar } from '../Modal/ModalTitleBar'
import type { LeavingFor } from '@/routing/pageLinks'

/**
 * Leaving ends the take, so the answer that goes saves it first
 * (hooks/useWorkspaceTake.ts). Staying is the default: it is the answer that
 * changes nothing, and the one the close button and Escape land on.
 */
export function ConfirmLeaveTakeModal(props: {
  page: LeavingFor
  respond: (leave: boolean) => void
}) {
  return (
    <>
      <ModalTitleBar
        onClose={() => {
          props.respond(false)
        }}
      >
        A recording is running
      </ModalTitleBar>
      <div
        style={{
          padding: 'var(--space-3)',
          display: 'flex',
          'flex-direction': 'column',
          gap: 'var(--space-4)',
        }}
      >
        <p style={{ margin: 0, 'font-size': '0.95rem', 'line-height': '1.4' }}>
          {PAGE_NAME[props.page]} opens in this tab. Leaving stops the recording
          and saves it to Recordings.
        </p>
        <div
          style={{
            display: 'flex',
            'justify-content': 'flex-end',
            gap: 'var(--space-2)',
          }}
        >
          <Button
            onClick={() => {
              props.respond(true)
            }}
          >
            Save and leave
          </Button>
          <Button
            style={{ 'background-color': '#4f46e5', color: 'white' }}
            onClick={() => {
              props.respond(false)
            }}
          >
            Stay
          </Button>
        </div>
      </div>
    </>
  )
}
