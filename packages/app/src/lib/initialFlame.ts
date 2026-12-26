/**
 * The flame the workspace opens on, and how to tell when that same flame
 * arrives again to be loaded.
 *
 * A Home or welcome hand-off, or a share link, that is ready before the
 * workspace mounts is the flame it opens on: for `?flame=` that is the usual
 * case, and so is a welcome tap made before the editor's code has loaded.
 * Its own effect then brings the same flame to be loaded, and nothing else
 * was ever on screen, so that load writes no undo step: an Undo there had
 * nothing to go back to but the default timeline. A link that resolves after
 * the mount, a `?s=` one fetched from the server, is a load like any other,
 * and one Undo brings back what was open (lib/loadUndo.ts).
 */
import { example1 } from '@/flame/examples/example1'
import { tryValidateFlame } from '@/flame/schema/flameSchema'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

export interface InitialFlame {
  readonly flame: FlameDescriptor
  /** Whether `incoming` is the flame the workspace opened on, the very
   *  object. True once: that flame handed over again later is a load. */
  readonly isOpenedOn: (incoming: unknown) => boolean
}

export function resolveInitialFlame(sources: {
  welcome?: unknown
  query?: unknown
  /** Told when `isOpenedOn` says yes. The load it answers writes nothing,
   *  so what that write did besides has to be done here: it detached the
   *  last finished take, which describes some other flame, from exports. A
   *  take can outlive a mount of the workspace (recorder/recorder.ts). */
  onOpenedOn?: () => void
}): InitialFlame {
  let source: unknown
  let flame: FlameDescriptor = example1
  for (const candidate of [sources.welcome, sources.query]) {
    const valid =
      candidate === undefined ? undefined : tryValidateFlame(candidate)
    if (valid) {
      source = candidate
      flame = valid
      break
    }
    if (candidate !== undefined && candidate === sources.query) {
      console.error(
        '[share] initial flame from query is invalid, falling back to example1',
        candidate,
      )
    }
  }
  return {
    flame,
    isOpenedOn: (incoming) => {
      const same = source !== undefined && incoming === source
      if (same) {
        source = undefined
        sources.onOpenedOn?.()
      }
      return same
    },
  }
}
