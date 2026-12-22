// Stop for a person's take while Home or the Arcade covers the editor that records it.
import { Show } from 'solid-js'
import { Portal } from 'solid-js/web'
import { Stop } from '@/icons'
import { workspaceIsVisible } from '@/lib/activeTab'
import { personTakeRunning, stopPersonTake } from '@/recorder/personTake'
import styles from './TakeRunningChip.module.css'

/**
 * Home and the Arcade cover the editor, which stays mounted underneath, so a
 * take started there keeps recording behind them, and the dock or the More
 * menu that holds its Stop is out of reach. This is that Stop, saving the
 * take the way the editor does (recorder/personTake.ts). On the editor itself
 * it never shows: the dock, or More on the phone, has it there.
 */
export function TakeRunningChip() {
  return (
    <Show when={personTakeRunning() && !workspaceIsVisible()}>
      <Portal>
        <div class={styles.chip} role="status" aria-live="polite">
          <span class={styles.dot} aria-hidden="true" />
          <span class={styles.label}>Recording</span>
          <button
            type="button"
            class={styles.stop}
            onClick={() => {
              void stopPersonTake()
            }}
          >
            <Stop class={styles.icon} aria-hidden="true" />
            Stop and save
          </button>
        </div>
      </Portal>
    </Show>
  )
}
