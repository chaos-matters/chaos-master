/**
 * Menu handlers that leave the editor for a page of its own: the Benchmark
 * Lab, the explorer or the flame atlas. The pages are web only (DESIGN.md,
 * decision 1), so in the native app these handlers are undefined, which
 * hides the touch layouts' menu items.
 *
 * Leaving is a plain same-tab navigation, so the editor's work reaches
 * Recents the way it does for any departure: the autosave's pagehide flush
 * (hooks/useWorkspaceAutosave.ts). Every way to one of them, its item in a
 * menu (the touch layouts' More menu, the desktop version menu) and, for the
 * explorer, a deep-zoom PNG dropped on the editor, asks first when that flush
 * would push a kept flame off a full Recents (`askBeforeLeaving`), and asks
 * first while a take records (`guardRunningTake`).
 */
import { formatExplorerHash } from '@chaos-master/core'
import { IS_NATIVE } from '@/lib/platform'
import { BENCHMARKS_PATH, EXPLORER_PATH, FLAME_ATLAS_PATH } from './appPath'
import type { ExplorerLocation } from '@chaos-master/core'

/** The pages of their own the editor can be left for. */
export type LeavingFor = 'benchmarks' | 'explorer' | 'flameAtlas'

/**
 * The editor's say in leaving for a page of its own, while an editor is
 * open: resolves true to go, false to stay. Set by the editor's autosave for
 * as long as it is mounted, so the menu links and the drop, which know
 * nothing of Recents, ask the same question the same way.
 */
let mayLeave: ((page: LeavingFor) => Promise<boolean>) | undefined

/**
 * Has every way to a page of its own settle `ask` before it leaves. Returns
 * the disposer, which lets go only of this `ask`: a newer one stays.
 */
export function askBeforeLeaving(
  ask: (page: LeavingFor) => Promise<boolean>,
): () => void {
  mayLeave = ask
  return () => {
    if (mayLeave === ask) mayLeave = undefined
  }
}

/**
 * The running take's say, asked before anything else: resolves false to
 * stay, undefined when no take of a person's is running, or the step that
 * ends and saves the take, which runs only once every other question has
 * been answered with a yes. A take therefore keeps recording whichever
 * question the person answers with Stay.
 */
export type TakeLeaveGuard = (
  page: LeavingFor,
) => Promise<false | undefined | (() => Promise<unknown>)>

let takeGuard: TakeLeaveGuard | undefined

/**
 * Has every way to a page of its own ask about the running take first
 * (hooks/useWorkspaceTake.tsx). Returns the disposer, which lets go only of
 * this `guard`.
 */
export function guardRunningTake(guard: TakeLeaveGuard): () => void {
  takeGuard = guard
  return () => {
    if (takeGuard === guard) takeGuard = undefined
  }
}

/** Opens `url` in this tab, once the editor, if there is one, agrees. A take
 *  that is running is saved to Recordings before the tab leaves. */
async function leaveFor(page: LeavingFor, url: string): Promise<void> {
  // Only a guard is awaited: with none, the editor's question is asked in
  // this same tick, as it always was.
  const endTake = takeGuard === undefined ? undefined : await takeGuard(page)
  if (endTake === false) return
  if (mayLeave !== undefined && !(await mayLeave(page))) return
  if (endTake) await endTake()
  window.location.assign(url)
}

export const openBenchmarkLab: (() => void) | undefined = IS_NATIVE
  ? undefined
  : () => {
      void leaveFor('benchmarks', BENCHMARKS_PATH)
    }

export const openExplorer: (() => void) | undefined = IS_NATIVE
  ? undefined
  : () => {
      void leaveFor('explorer', EXPLORER_PATH)
    }

export const openFlameAtlas: (() => void) | undefined = IS_NATIVE
  ? undefined
  : () => {
      void leaveFor('flameAtlas', FLAME_ATLAS_PATH)
    }

/** The same three under the names the touch layouts' More menu takes. */
export const pageMenuHandlers = {
  onOpenBenchmarkLab: openBenchmarkLab,
  onOpenExplorer: openExplorer,
  onOpenFlameAtlas: openFlameAtlas,
}

/**
 * Opens the explorer at a location, in this tab: what dropping a deep-zoom
 * PNG on the editor does. Settles once it has left or stayed. Undefined in
 * the native build, like the others.
 */
export const openExplorerAt:
  ((location: ExplorerLocation) => Promise<void>) | undefined = IS_NATIVE
  ? undefined
  : (location) =>
      leaveFor('explorer', `${EXPLORER_PATH}${formatExplorerHash(location)}`)
