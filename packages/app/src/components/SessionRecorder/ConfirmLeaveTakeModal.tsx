// The question before the editor is left for a page of its own while a person's take records.
import { PAGE_NAME } from '../LoadFlameModal/ConfirmOverwriteRecentModal'
import { ConfirmDialog } from '../Modal/ConfirmDialog'
import type { LeavingFor } from '@/routing/pageLinks'

/**
 * Leaving ends the take, so the answer that goes saves it first
 * (hooks/useWorkspaceTake.tsx). Staying is the default: it is the answer that
 * changes nothing, and the one the close button and Escape land on.
 */
export function ConfirmLeaveTakeModal(props: {
  page: LeavingFor
  respond: (leave: boolean) => void
}) {
  return (
    <ConfirmDialog
      title="A recording is running"
      onClose={() => {
        props.respond(false)
      }}
      other={{
        label: 'Save and leave',
        run: () => {
          props.respond(true)
        },
      }}
      main={{
        label: 'Stay',
        run: () => {
          props.respond(false)
        },
      }}
    >
      <p>
        {PAGE_NAME[props.page]} opens in this tab. Leaving stops the recording
        and saves it to Recordings.
      </p>
    </ConfirmDialog>
  )
}
