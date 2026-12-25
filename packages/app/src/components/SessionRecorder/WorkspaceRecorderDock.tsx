// The recorder dock as the workspace mounts it: once in the desktop bottom bar, once over the canvas on the tablet deck layout.
import { Show } from 'solid-js'
import { agentDriving } from '@/arcade/pilot'
import { animationExportRunning } from '@/flame/renderStats'
import { isSessionRecording } from '@/recorder/recorder'
import { deckRecorderOffset, deckRecorderVisible, setDeckRecorderOffset, setDeckRecorderVisible, } from './recorderUi'
import { SessionRecorderDock } from './SessionRecorderDock'
import styles from './WorkspaceRecorderDock.module.css'
import type { Accessor } from 'solid-js'
import type { RecorderPlace } from './recorderUi'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { ReplayFocusPreparationHandler } from '@/recorder/focusPreparation'
import type { SessionStartExtras } from '@/recorder/recorder'
import type { ReplayTarget } from '@/recorder/replay'
import type { ReplayVideoExportRequest } from '@/recorder/replayInterfaceVideo'
import type { RecordedSession } from '@/recorder/schema'

/**
 * Everything the workspace hands the dock, in one value, so the two places
 * that mount it cannot drift apart.
 */
export interface WorkspaceRecorderBinding {
  flameDescriptor: FlameDescriptor
  /** Timeline, audio and editor side state to snapshot when a take starts. */
  startExtras: () => SessionStartExtras
  /** Runs only after the recorder accepts the snapshot: freezes wall-clock
   *  playback (hooks/useWorkspaceTake.tsx). */
  onRecordingStarted: () => void
  replayTarget: ReplayTarget
  prepareReplayFocus?: ReplayFocusPreparationHandler
  replaySession: Accessor<RecordedSession | undefined>
  openReplaySession: (session: RecordedSession | undefined) => void
  /** Bumped when a take reaches Recordings from outside the dock. */
  libraryRevision: Accessor<number>
  exportReplayVideo?: (
    request: ReplayVideoExportRequest,
  ) => Promise<void> | void
  setReplayPresentation: (state: {
    playing: boolean
    timelineTargeted: boolean
  }) => void
  /** Wall-clock playback is running. */
  isPlaying: Accessor<boolean>
}

export function WorkspaceRecorderDock(props: {
  binding: WorkspaceRecorderBinding
  hide?: { run: () => void; comeBack: string }
  place?: RecorderPlace
}) {
  return (
    <SessionRecorderDock
      flameDescriptor={props.binding.flameDescriptor}
      startExtras={props.binding.startExtras}
      onRecordingStarted={props.binding.onRecordingStarted}
      target={props.binding.replayTarget}
      onPrepareAction={props.binding.prepareReplayFocus}
      session={props.binding.replaySession()}
      onSessionChange={props.binding.openReplaySession}
      libraryRevision={props.binding.libraryRevision()}
      onExportVideo={props.binding.exportReplayVideo}
      onReplayPresentationChange={props.binding.setReplayPresentation}
      busy={animationExportRunning() || props.binding.isPlaying()}
      replayBlocked={animationExportRunning()}
      hide={props.hide}
      place={props.place}
    />
  )
}

/**
 * The tablet deck layout's recorder. Hidden until asked for from More, on its
 * own preference (`deckRecorderVisible`), and up whatever that says while a
 * take runs, so the take's Stop is on screen whenever the controls are: show
 * mode hides it with the rest, and a tap shows the way back. Never while an
 * agent's take runs, the same rule as the desktop bottom bar's: the pilot's
 * own Stop is the one on screen then.
 *
 * It sits in the canvas's bottom leading corner beside the navigation rail:
 * the deck holds the trailing edge, the rail the leading one, and nothing of
 * the canvas's own is drawn in that corner.
 */
export function DeckRecorder(props: { binding: WorkspaceRecorderBinding }) {
  return (
    <Show
      when={(deckRecorderVisible() || isSessionRecording()) && !agentDriving()}
    >
      <div class={styles.deck}>
        <WorkspaceRecorderDock
          binding={props.binding}
          hide={{
            run: () => {
              setDeckRecorderVisible(false)
            },
            comeBack: 'from More',
          }}
          place={[deckRecorderOffset, setDeckRecorderOffset]}
        />
      </div>
    </Show>
  )
}
