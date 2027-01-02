// Tells a change that the music made from one that an edit made: the overlay
// gives each frame of music as a new array (utils/renderedFlame.ts), so a
// change under the same one is an edit.
import { untrack } from 'solid-js'
import type { Accessor } from 'solid-js'
import type { AudioTargetValue } from '@/utils/audioMapping'

/** What one frame of music sets in the flame. */
export type MusicFrame = readonly AudioTargetValue[]

/** What the frame makes of the zoom: a factor on the flame's own, which an edit of that leaves as it is, or the zoom itself. */
function zoomIn(frame: MusicFrame): number {
  const row = frame.findLast(
    ({ target }) => target.kind === 'renderSetting' && target.param === 'zoom',
  )
  return row ? row.value / (row.own ?? 1) : 1
}

/** Is the zoom another one than in the frame before? Every frame names it, moved or not. */
export const zooms = (frame: MusicFrame, before: MusicFrame | undefined) =>
  before !== undefined && Math.abs(zoomIn(frame) / zoomIn(before) - 1) > 1e-6

/** Answers whether a new frame of music came since it was last asked, one that `moves` what it is asked for. */
export function createMusicWatch(
  frame: () => Accessor<MusicFrame | undefined> | undefined,
  moves: (frame: MusicFrame, before: MusicFrame | undefined) => boolean = () =>
    true,
): () => boolean {
  let last: MusicFrame | undefined
  return () => {
    const now = untrack(() => frame()?.())
    if (now === undefined || now === last) return false
    const before = last
    last = now
    return moves(now, before)
  }
}
