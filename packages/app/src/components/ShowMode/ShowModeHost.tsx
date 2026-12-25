// The ways in and out of show mode (stores/showMode.ts): the bare H key and
// Escape, Back in the Android app (lib/backStack.ts), and the restore button,
// which shows when the pointer moves or the screen is tapped and fades after a
// moment, as a video player's controls do, with the cursor hidden meanwhile.
// Show mode does not start, and ends, while the editor is covered, a
// main-canvas export runs, the agent owns the keyboard, a tour runs or the GPU
// is gone, whose message it would hide; a dialog keeps its own keys.
import { createEffect, createSignal, onCleanup, Show } from 'solid-js'
import { editorCovered } from '@/arcade/editorCover'
import { pilotOwnsKeyboard } from '@/arcade/pilot'
import { useSpotlightTour } from '@/contexts/SpotlightTourContext'
import { animationExportRunning } from '@/flame/renderStats'
import { Eye } from '@/icons'
import { createBackLayer } from '@/lib/backStack'
import { isGpuTerminallyDown } from '@/lib/gpuStatus'
import { dialogIsOpen } from '@/lib/openDialog'
import { letBrowserHandleActiveInput } from '@/shortcuts/activeInputGuard'
import { blockShowMode, exitShowMode, showMode, showModeBlocked, toggleShowMode, } from '@/stores/showMode'
import ui from './ShowMode.module.css'

/** How long the restore button stays after the last move or tap. */
export const SHOW_MODE_IDLE_MS = 2500

/** Bare H, the one key show mode answers to besides Escape. */
function isShowModeKey(ev: KeyboardEvent): boolean {
  return (
    ev.code === 'KeyH' &&
    !ev.ctrlKey &&
    !ev.metaKey &&
    !ev.altKey &&
    !ev.shiftKey
  )
}

export function ShowModeHost() {
  const tour = useSpotlightTour()
  onCleanup(
    blockShowMode(
      () =>
        editorCovered() ||
        animationExportRunning() ||
        pilotOwnsKeyboard() ||
        tour.isActive() ||
        isGpuTerminallyDown(),
    ),
  )
  createEffect(() => {
    if (showMode() && showModeBlocked()) exitShowMode()
  })
  createBackLayer(showMode, exitShowMode, 'Show mode')

  const root = document.documentElement
  createEffect(() => {
    root.toggleAttribute('data-show-mode', showMode())
  })

  // Capture, so the key reaches show mode before the panels' own Escape.
  function onKeydown(ev: KeyboardEvent) {
    if (dialogIsOpen()) return
    if (isShowModeKey(ev)) {
      if (letBrowserHandleActiveInput(document.activeElement, ev)) return
      if (!showMode() && showModeBlocked()) return
      ev.preventDefault()
      ev.stopImmediatePropagation()
      if (!ev.repeat) toggleShowMode()
    } else if (ev.key === 'Escape' && showMode()) {
      ev.preventDefault()
      ev.stopImmediatePropagation()
      exitShowMode()
    }
  }
  window.addEventListener('keydown', onKeydown, { capture: true })

  const [awake, setAwake] = createSignal(false)
  const [focusShown, setFocusShown] = createSignal(false)
  let sleep: ReturnType<typeof setTimeout> | undefined

  function wake() {
    setAwake(true)
    clearTimeout(sleep)
    sleep = setTimeout(() => setAwake(false), SHOW_MODE_IDLE_MS)
  }
  createEffect(() => {
    if (!showMode()) return
    // Tab reaches the restore button, the one control left; focus goes back
    // to what had it when show mode ends. Moving focus onto the button here
    // would keep it on screen after a key press, as a focused control.
    const before = document.activeElement
    wake()
    // Capture: the canvas's camera keeps its pointer events to itself.
    const listen = { passive: true, capture: true }
    window.addEventListener('pointermove', wake, listen)
    window.addEventListener('pointerdown', wake, listen)
    onCleanup(() => {
      window.removeEventListener('pointermove', wake, listen)
      window.removeEventListener('pointerdown', wake, listen)
      clearTimeout(sleep)
      setAwake(false)
      if (before instanceof HTMLElement && before.isConnected) {
        before.focus({ preventScroll: true })
      }
    })
  })
  const shown = () => awake() || focusShown()
  createEffect(() => {
    root.toggleAttribute('data-show-idle', showMode() && !shown())
  })

  onCleanup(() => {
    window.removeEventListener('keydown', onKeydown, { capture: true })
    exitShowMode()
    root.removeAttribute('data-show-mode')
    root.removeAttribute('data-show-idle')
  })

  return (
    <Show when={showMode()}>
      <button
        type="button"
        class={ui.restore}
        classList={{ [ui.shown as string]: shown() }}
        aria-label="Show controls"
        aria-keyshortcuts="H Escape"
        title="Show controls (H)"
        onClick={exitShowMode}
        onFocus={(e) =>
          setFocusShown(e.currentTarget.matches(':focus-visible'))
        }
        onBlur={() => setFocusShown(false)}
      >
        <Eye />
      </button>
    </Show>
  )
}
