import { Show } from 'solid-js'
import { MAX_RECENT_FLAMES } from '../../utils/recentFlames'
import { ConfirmDialog } from '../Modal/ConfirmDialog'
import type { LeavingFor } from '@/routing/pageLinks'

/**
 * What the user did that needs the oldest kept flame's place. 'save' is the
 * wording the question always had, for Save for Later and for opening
 * another document; the others are the editor being left for a page of its
 * own, which puts the open flame in Recents on the way out
 * (routing/pageLinks.ts). The same question, in the words of what was just
 * done.
 */
export type OverwriteOccasion = 'save' | LeavingFor

/** The page being opened, as the questions on the way out name it. */
export const PAGE_NAME: Record<LeavingFor, string> = {
  benchmarks: 'The Benchmark Lab',
  explorer: 'The explorer',
  flameAtlas: 'Flame atlas',
}

type ConfirmOverwriteRecentModalProps = {
  oldestName: string
  occasion?: OverwriteOccasion
  respond: (confirmed: boolean) => void
}

export function ConfirmOverwriteRecentModal(
  props: ConfirmOverwriteRecentModalProps,
) {
  const leavingFor = () =>
    props.occasion === 'save' ? undefined : props.occasion
  const leaving = () => leavingFor() !== undefined

  function handleConfirm() {
    props.respond(true)
  }

  function handleCancel() {
    props.respond(false)
  }

  return (
    <ConfirmDialog
      title={leaving() ? 'Recents is full' : 'Save Limit Reached'}
      onClose={handleCancel}
      other={{
        label: leaving() ? 'Stay in the editor' : 'Cancel',
        run: handleCancel,
      }}
      main={{
        label: leaving() ? 'Replace and open' : 'Replace Oldest',
        run: handleConfirm,
      }}
    >
      <p>
        <Show
          when={leavingFor()}
          fallback={
            <>
              You have reached the limit of {MAX_RECENT_FLAMES} saved flames.
              Would you like to overwrite the oldest saved flame (
              <strong>{props.oldestName}</strong>)?
            </>
          }
        >
          {(page) => (
            <>
              {PAGE_NAME[page()]} opens in this tab, and the flame you're
              editing goes to Recents on the way out. Recents holds{' '}
              {MAX_RECENT_FLAMES} flames, so making room deletes the oldest:{' '}
              <strong>{props.oldestName}</strong>.
            </>
          )}
        </Show>
      </p>
    </ConfirmDialog>
  )
}
