// Show mode: every control off the screen and only the flame on it, for a
// performer, a DJ or anyone watching the show. One signal, the only source:
// the root carries it as data-show-mode, App.module.css hides the chrome from
// it, and the framing drops its covers. Never persisted and never recorded as
// a step: it changes what is on screen, not the flame. ShowModeHost gives the
// ways in and out (H, Escape, the restore button, Back in the Android app).
import { createSignal } from 'solid-js'
import type { Accessor } from 'solid-js'

const [showMode, setShowMode] = createSignal(false)
export { showMode }

/**
 * What keeps show mode from starting, and ends it once one turns true: the
 * workspace and its layers register theirs (a replay playing, the editor
 * under a page, a main-canvas export, a tour, the audio wiring editor).
 */
const [blockers, setBlockers] = createSignal<readonly Accessor<boolean>[]>([])

/** Registers `blocked`; the returned function takes it away again. */
export function blockShowMode(blocked: Accessor<boolean>): () => void {
  setBlockers((list) => [...list, blocked])
  return () => {
    setBlockers((list) => list.filter((item) => item !== blocked))
  }
}

/** Whether something keeps show mode from running now. */
export const showModeBlocked = (): boolean =>
  blockers().some((blocked) => blocked())

/** Starts show mode, unless something blocks it. True when it is on. */
export function enterShowMode(): boolean {
  if (showModeBlocked()) return false
  setShowMode(true)
  return true
}

export function exitShowMode(): void {
  setShowMode(false)
}

export function toggleShowMode(): void {
  if (showMode()) exitShowMode()
  else enterShowMode()
}
