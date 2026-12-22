/**
 * What a replay says about the steps it did not apply: a step its command
 * refused (`rejectArgs`) is marked "Skipped" in the list with the reason, the
 * replay plays on past it, and the end says how many it skipped. A replay that
 * applied every step ends as it always has, with "Replay complete".
 */
import { Show } from 'solid-js'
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
