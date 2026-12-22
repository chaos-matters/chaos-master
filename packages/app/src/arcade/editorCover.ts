// What lies over the editor: a page that hides all of it, or a view with its own top bar, for which a first-run question waits.
import { createSignal } from 'solid-js'
import { workspaceIsVisible } from '@/lib/activeTab'
import { duelShowing, duelSidebarOpen } from './duel'
import { pilot } from './pilot'

/**
 * A duel's stage over the whole screen. Asked for the sidebar it steps aside,
 * and the editor behind it is in view and in use again: the raised sidebar on
 * a desktop, the touch controls where there is none.
 */
export const duelFillsScreen = (): boolean =>
  duelShowing() && !duelSidebarOpen()

/**
 * True while a page lies over the whole editor: Home, the Arcade hub or a
 * duel. The editor stays mounted underneath with all it holds, so its
 * controls are inert meanwhile, or Tab and a screen reader go on into them
 * unseen, and its canvas draws nothing.
 */
export const pageOverEditor = (): boolean =>
  !workspaceIsVisible() || duelFillsScreen()

/**
 * The Arena is local state of the workspace (hooks/useWorkspaceArena.ts),
 * which mirrors it here so code outside the workspace can read it.
 */
const [arenaShowing, setArenaShowing] = createSignal(false)
export { setArenaShowing }

/**
 * True while the editor is not what the viewer is looking at: Home or the
 * Arcade hub is the active tab, the Arena is open, a duel is on screen, or an
 * Arcade session (Cinema, Lessons, Beats) is running or showing its result.
 *
 * Each of these has its own top bar in the top-right corner, where the toast
 * column is: a question raised there covers the view's own controls, as the
 * auto-save question covered Exit Arena.
 */
export function editorCovered(): boolean {
  return (
    !workspaceIsVisible() ||
    arenaShowing() ||
    duelShowing() ||
    pilot().phase !== 'idle'
  )
}
