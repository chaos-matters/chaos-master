// The editor's side of a take: the question before leaving while one records, and the recovery of a take a closed page left behind.
import { lazy, onCleanup, onMount, Suspense } from 'solid-js'
import { useRequestModal } from '@/components/Modal/ModalContext'
import { personTakeRunning, stopAndSavePersonTake } from '@/recorder/personTake'
import { adoptOrphanedDrafts } from '@/recorder/takeDraft'
import { guardRunningTake } from '@/routing/pageLinks'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { ShowToast } from '@/recorder/personTake'

const ConfirmLeaveTakeModal = lazy(() =>
  import('@/components/SessionRecorder/ConfirmLeaveTakeModal').then((m) => ({
    default: m.ConfirmLeaveTakeModal,
  })),
)

export interface UseWorkspaceTakeParams {
  flameDescriptor: FlameDescriptor
  showToast: ShowToast
  /** Recordings changed under the library: refetch it. */
  onLibraryChanged: () => void
}

/**
 * What the editor does about a person's take when the page goes:
 *
 *  - Leaving for a page of the app's own asks first while a take runs, and
 *    a yes saves the take before the tab goes (routing/pageLinks.ts).
 *  - A take a closed or crashed page left behind is saved to Recordings
 *    when the editor starts, with a toast that says so (recorder/takeDraft.ts).
 */
export function useWorkspaceTake(params: UseWorkspaceTakeParams) {
  const requestModal = useRequestModal()

  const stopAndSave = () =>
    stopAndSavePersonTake({
      flameName: params.flameDescriptor.metadata?.name,
      showToast: params.showToast,
      onStored: params.onLibraryChanged,
    })

  onCleanup(
    guardRunningTake(async (page) => {
      if (!personTakeRunning()) return undefined
      const leave = await requestModal<boolean>({
        content: ({ respond }) => (
          <Suspense>
            <ConfirmLeaveTakeModal page={page} respond={respond} />
          </Suspense>
        ),
      })
      return leave ? stopAndSave : false
    }),
  )

  onMount(() => {
    void adoptOrphanedDrafts((name) => {
      params.onLibraryChanged()
      params.showToast(
        `"${name}" was still recording when the page closed. It's in Recordings now.`,
        6000,
      )
    })
  })
}
