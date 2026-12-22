/**
 * What a replay says about the steps it did not apply in full: a step its
 * command refused (`rejectArgs`) is marked "Skipped" in the list with the
 * reason, the replay plays on past it, and the end says how many it skipped. A
 * replay that applied every step ends as it always has, with "Replay
 * complete". A take that wanted an audio file the viewer has not loaded names
 * it once, at the step that wanted it.
 */
import { createEffect, Show, untrack } from 'solid-js'
import { useOptionalToast } from '@/contexts/ToastContext'
import styles from './ReplaySkips.module.css'
import type { SessionPlayer } from '@/recorder/player'

/** How a replay that reached its last step ends. */
export function replayEndText(skipped: number): string {
  if (skipped === 0) return 'Replay complete.'
  return `Replay finished, ${skipped} step${skipped === 1 ? '' : 's'} skipped.`
}

/** The replay's live status: where it is, and how it ended. */
export function replayStatusText(
  player: Pick<SessionPlayer, 'total' | 'stepIndex' | 'isFinished' | 'skipped'>,
  caption: (index: number) => string,
): string {
  const index = player.stepIndex()
  if (player.total === 0) return 'Replay has no steps.'
  if (index < 0) return `Replay ready. ${player.total} steps.`
  const prefix = player.isFinished()
    ? `${replayEndText(player.skipped().size)} `
    : ''
  return `${prefix}Step ${index + 1} of ${player.total}: ${caption(index)}.`
}

/** The line under a skipped step in the list. */
export function SkippedStep(props: { reason: string | undefined }) {
  return (
    <Show when={props.reason}>
      {(reason) => (
        <p class={styles.skipped} data-replay-skipped>
          <span class={styles.tag}>Skipped</span> {reason()}
        </p>
      )}
    </Show>
  )
}

/** What a replay says when its take wanted audio file `name`. */
export function audioNeededText(name: string): string {
  return `This take used ${name}. Load it to hear the reactivity.`
}

/** The line under the step that wanted an audio file the viewer lacks. */
export function AudioNeededStep(props: {
  player: Pick<SessionPlayer, 'audioNeeded'>
  index: number
}) {
  const needed = () => props.player.audioNeeded()
  return (
    <Show when={needed()?.index === props.index ? needed() : undefined}>
      {(audio) => (
        <p class={styles.skipped} data-replay-audio-needed>
          {audioNeededText(audio().name)}
        </p>
      )}
    </Show>
  )
}

/** Say it once on screen as the replay reaches that step, whether or not the
 *  step list is showing. Not while a video of the interface records the
 *  replay: a video says nothing a take did not do. */
export function useAudioNeededToast(
  player: Pick<SessionPlayer, 'audioNeeded'>,
  recordingVideo: () => boolean = () => false,
): void {
  const toast = useOptionalToast()
  createEffect(() => {
    const audio = player.audioNeeded()
    if (!audio || untrack(recordingVideo)) return
    toast?.showToast(audioNeededText(audio.name), 6000)
  })
}

/** The end of a replay that skipped a step, said on screen as well. */
export function ReplayEndNote(props: {
  player: Pick<SessionPlayer, 'isFinished' | 'skipped'>
}) {
  const skipped = () => props.player.skipped().size
  return (
    <Show when={props.player.isFinished() && skipped() > 0}>
      <p class={styles.end} data-replay-end>
        {replayEndText(skipped())}
      </p>
    </Show>
  )
}

/** Everything a step's row says beside its label: why it was skipped, and
 *  the audio file it wanted. */
export function StepNotes(props: {
  player: Pick<SessionPlayer, 'skipped' | 'audioNeeded'>
  index: number
}) {
  return (
    <>
      <SkippedStep reason={props.player.skipped().get(props.index)} />
      <AudioNeededStep player={props.player} index={props.index} />
    </>
  )
}

/** The panel's notices about the take as a whole: the end of a replay that
 *  skipped a step, and the audio file it wanted, said once. */
export function ReplayNotices(props: {
  player: Pick<SessionPlayer, 'isFinished' | 'skipped' | 'audioNeeded'>
  recordingVideo: () => boolean
}) {
  useAudioNeededToast(props.player, () => props.recordingVideo())
  return <ReplayEndNote player={props.player} />
}
