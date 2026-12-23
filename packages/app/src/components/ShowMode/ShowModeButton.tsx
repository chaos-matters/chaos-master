// The button that starts show mode (stores/showMode.ts), one component for
// every place that offers it: the audio panel's header, the desktop's
// floating actions, the phone's top bar and the tablet's navigation rail.
import { EyeOff } from '@/icons'
import { enterShowMode, showModeBlocked } from '@/stores/showMode'

export function ShowModeButton(props: {
  class?: string
  iconClass?: string
  /** Shown beside the icon, where the host labels its items. */
  label?: string
}) {
  return (
    <button
      type="button"
      class={props.class}
      aria-label="Show mode"
      aria-keyshortcuts="H"
      title="Show mode (H)"
      disabled={showModeBlocked()}
      onClick={() => {
        enterShowMode()
      }}
    >
      <EyeOff class={props.iconClass} />
      {props.label}
    </button>
  )
}
