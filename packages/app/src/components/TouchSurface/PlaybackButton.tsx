// Pause and play for an animated flame on the touch layouts, which mount no
// timeline. Only there while the flame has an animation that is switched on.
import { Show, useContext } from 'solid-js'
import { TimelineContext } from '@/contexts/TimelineContext'
import { animationExportRunning } from '@/flame/renderStats'
import { Pause, PlayPause } from '@/icons'
import { haptic } from '@/lib/haptics'

export function PlaybackButton(props: { class?: string; iconClass?: string }) {
  const timeline = useContext(TimelineContext)
  const playing = () => timeline?.isPlaying() ?? false
  const name = () => (playing() ? 'Pause animation' : 'Play animation')

  return (
    <Show when={timeline?.animationEnabled() && timeline.tracks().length > 0}>
      <button
        type="button"
        class={props.class}
        title={name()}
        aria-label={name()}
        // A moving playhead would reach into the frames being rendered, so it
        // can only be stopped then.
        disabled={animationExportRunning() && !playing()}
        onPointerDown={() => {
          haptic.impactLight()
        }}
        onClick={() => {
          timeline?.togglePlay()
        }}
      >
        <Show
          when={playing()}
          fallback={<PlayPause class={props.iconClass} aria-hidden="true" />}
        >
          <Pause class={props.iconClass} aria-hidden="true" />
        </Show>
      </button>
    </Show>
  )
}
