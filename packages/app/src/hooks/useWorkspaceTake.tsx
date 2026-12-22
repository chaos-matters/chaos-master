// The editor's side of a take: Record and Stop for the More menu, the question before leaving, the recovery of a take a closed page left behind, and the recorder as the Arcade drives it.
import { lazy, onCleanup, onMount, Suspense } from 'solid-js'
import { alsoAskWhile } from '@/arcade/leaveSitePrompt'
import { agentDriving } from '@/arcade/pilot'
import { useRequestModal } from '@/components/Modal/ModalContext'
import { deckRecorderVisible, setDeckRecorderVisible, setRecorderCollapsed, setRecorderVisible, } from '@/components/SessionRecorder/recorderUi'
import { Eye, EyeOff, Record, Stop } from '@/icons'
import { setActiveTab } from '@/lib/activeTab'
import { personTakeRunning, provideTakeStop, startPersonTake, stopAndSavePersonTake, } from '@/recorder/personTake'
import { cancelSessionRecording, isSessionRecording, recordedActionCount, startSessionRecording, stopSessionRecording, withRecordingSuppressed, } from '@/recorder/recorder'
import { adoptOrphanedDrafts } from '@/recorder/takeDraft'
import { guardRunningTake } from '@/routing/pageLinks'
import { deckFits } from '@/stores/workspaceLayoutStore'
import { storeSession } from '@/utils/sessionsDB'
import type { CommandContext } from '@/commands/types'
import type { MoreMenuItem } from '@/components/Shell/moreMenuItems'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { ShowToast } from '@/recorder/personTake'
import type { SessionStartExtras } from '@/recorder/recorder'
import type { RecordedSession } from '@/recorder/schema'

const ConfirmLeaveTakeModal = lazy(() =>
  import('@/components/SessionRecorder/ConfirmLeaveTakeModal').then((m) => ({
    default: m.ConfirmLeaveTakeModal,
  })),
)

export interface UseWorkspaceTakeParams {
  flameDescriptor: FlameDescriptor
  /** The workspace snapshot every take starts from, the dock's and the
   *  Arcade's alike. */
  startExtras: () => SessionStartExtras
  timeline: { isPlaying: () => boolean; pause: () => void }
  /** A main-canvas animation export owns the document. */
  blocked: () => boolean
  showToast: ShowToast
  /** Recordings changed under the library: refetch it. */
  onLibraryChanged: () => void
  openReplaySession: (session: RecordedSession | undefined) => void
}

/**
 * Where a person's take is started and ended outside the dock, and what the
 * editor does about a take when the page goes:
 *
 *  - The touch layouts' More menu offers the recorder (`recorderItem`): on
 *    the phone rail, Record and, while a take runs, Stop and save; on the
 *    tablet deck, which has room for the dock, Show or Hide recorder. Never
 *    while an agent's take runs: that take is the pilot's to stop.
 *  - Leaving for a page of the app's own asks first while a take runs, and
 *    a yes saves the take before the tab goes (routing/pageLinks.ts). A
 *    reload or a closed tab asks through the browser's own prompt
 *    (arcade/leaveSitePrompt.ts).
 *  - A take a closed or crashed page left behind is saved to Recordings
 *    when the editor starts, with a toast that says so (recorder/takeDraft.ts).
 *  - Surfaces that cover the editor can stop the take as the editor would
 *    (`provideTakeStop`).
 */
export function useWorkspaceTake(params: UseWorkspaceTakeParams) {
  const requestModal = useRequestModal()

  /** Wall-clock playback is not authored session state: a take starts from a
   *  still timeline. Recorder plumbing, not a step of the new take. */
  const freezePlayback = () => {
    if (params.timeline.isPlaying()) {
      withRecordingSuppressed(() => {
        params.timeline.pause()
      })
    }
  }

  const start = () =>
    startPersonTake({
      flame: params.flameDescriptor,
      extras: params.startExtras,
      onStarted: freezePlayback,
      blocked: params.blocked(),
      showToast: params.showToast,
    })

  const stopAndSave = () =>
    stopAndSavePersonTake({
      flameName: params.flameDescriptor.metadata?.name,
      showToast: params.showToast,
      onStored: params.onLibraryChanged,
    })

  onCleanup(provideTakeStop(stopAndSave))
  onCleanup(alsoAskWhile(personTakeRunning))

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

  /** The recorder's row in the More menu, for the layout on screen. */
  const recorderItem = (): MoreMenuItem | undefined => {
    if (agentDriving()) return undefined
    if (personTakeRunning()) {
      return {
        label: 'Stop and save',
        Icon: Stop,
        run: () => {
          void stopAndSave()
        },
      }
    }
    if (isSessionRecording()) return undefined
    if (deckFits()) {
      return deckRecorderVisible()
        ? {
            label: 'Hide recorder',
            Icon: EyeOff,
            run: () => {
              setDeckRecorderVisible(false)
            },
          }
        : {
            label: 'Show recorder',
            Icon: Eye,
            run: () => {
              // The dock is the editor's: over Home or the Arcade hub it
              // would show behind the page.
              setActiveTab('workspace')
              setDeckRecorderVisible(true)
            },
          }
    }
    return {
      label: 'Record',
      Icon: Record,
      run: () => {
        if (start()) params.showToast('Recording started', 2500)
      },
    }
  }

  /**
   * The recorder as the Arcade pilot drives it. Starting a take from a tool
   * must be indistinguishable from pressing Record in the dock, hence the
   * shared extras closure and the same freeze of wall-clock playback. It
   * keeps no draft: the Arcade tells the agent about a session a reload cut
   * short its own way (arcade/interruptedSession.ts).
   */
  const agentRecorder: NonNullable<CommandContext['recorder']> = {
    isRecording: isSessionRecording,
    start: (now) => {
      const result = startSessionRecording(
        params.flameDescriptor,
        params.startExtras(),
        now,
      )
      if (result.ok) freezePlayback()
      return result
    },
    stop: stopSessionRecording,
    cancel: cancelSessionRecording,
    save: async (session, name) => {
      await storeSession(session, name)
      params.onLibraryChanged()
    },
    openReplay: (session) => {
      // The dock is only mounted while it is visible or recording, and the
      // pilot hides it for the duration of a take. Without this, a user who
      // had the dock switched off clicks Replay on the end card and nothing
      // happens. The setters no-op while a task is pending, which is the
      // correct behaviour here too.
      if (deckFits()) setDeckRecorderVisible(true)
      else setRecorderVisible(true)
      setRecorderCollapsed(false)
      params.openReplaySession(session)
    },
    actionCount: recordedActionCount,
  }

  return { freezePlayback, recorderItem, agentRecorder }
}
