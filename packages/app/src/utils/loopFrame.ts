import { defaultConfig } from './timeline'
import type { TimelineConfig } from './timeline'

/** The frame a hovered tile's loop is at: on the animation's own timeline, or
 *  the default one where it has none. */
export function loopFrameAt(
  elapsedMs: number,
  { fps, endFrame }: TimelineConfig = defaultConfig(),
): number {
  return Math.floor((elapsedMs / 1000) * fps) % endFrame
}
